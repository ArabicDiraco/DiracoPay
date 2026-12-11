using System.Security.Cryptography;
using System.Text;
using System.Text.RegularExpressions;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using ArabicDiraco.Application.Interfaces;
using ArabicDiraco.Domain.Entities;

namespace ArabicDiraco.Api.Controllers.v1;

/// <summary>
/// Diraco Pay (pay.diraco.com): receipts of DIRACO invoice payments. Only the Pay site's server calls this,
/// with the shared key in <c>X-Diraco-Pay-Key</c> (configuration <c>DiracoPay:ServiceKey</c>, at least 32
/// characters). The payer is identified by their central DIRACO user id (auth.diraco.com), which the Pay site
/// passes on; a receipt with an owner is only shown for that owner. Without a key configured the endpoints
/// answer 503. No payment provider is connected yet: every receipt is a test receipt and no money moves.
/// </summary>
[ApiController]
[AllowAnonymous]
[Route("api/v1/diraco-pay")]
[Produces("application/json")]
public partial class DiracoPayController : ControllerBase
{
    public const string KeyHeader = "X-Diraco-Pay-Key";
    private static readonly string[] Currencies = { "EUR", "AED", "USD" };
    private const long MaxAmountMinor = 1_000_000_00;

    private readonly IApplicationDbContext _db;
    private readonly IConfiguration _configuration;

    public DiracoPayController(IApplicationDbContext db, IConfiguration configuration)
    {
        _db = db;
        _configuration = configuration;
    }

    public record CreateReceiptRequest(
        decimal Amount,
        string? Currency,
        string? Reference,
        string? PayerName,
        string? PayerEmail,
        string? Note,
        string? CentralUserId,
        string? IdempotencyKey);

    public record ReceiptDto(
        string Id,
        decimal Amount,
        string Currency,
        string Reference,
        string PayerName,
        string PayerEmail,
        string Note,
        string Status,
        DateTime CreatedAtUtc);

    /// <summary>Records a confirmed payment and returns its receipt. The same idempotency key returns the same receipt.</summary>
    [HttpPost("receipts")]
    public async Task<IActionResult> Create([FromBody] CreateReceiptRequest request, CancellationToken ct)
    {
        if (KeyProblem() is { } problem) return problem;

        var errors = new Dictionary<string, string>();
        var amountMinor = decimal.Round(request.Amount * 100m, 0);
        if (request.Amount * 100m != amountMinor) errors["amount"] = "Use at most two decimals.";
        else if (amountMinor < 100 || amountMinor > MaxAmountMinor) errors["amount"] = "The amount must be between 1 and 1,000,000.";
        var currency = (request.Currency ?? "").Trim().ToUpperInvariant();
        if (!Currencies.Contains(currency)) errors["currency"] = "Choose EUR, AED or USD.";
        var reference = (request.Reference ?? "").Trim();
        if (reference.Length is 0 or > 40 || !ReferencePattern().IsMatch(reference)) errors["reference"] = "Invalid invoice or reference number.";
        var payerName = (request.PayerName ?? "").Trim();
        if (payerName.Length is 0 or > 100) errors["payerName"] = "Enter the payer's name.";
        var payerEmail = (request.PayerEmail ?? "").Trim();
        if (payerEmail.Length > 200 || !EmailPattern().IsMatch(payerEmail)) errors["payerEmail"] = "Enter a valid email address.";
        var note = (request.Note ?? "").Trim();
        if (note.Length > 200) errors["note"] = "Use at most 200 characters.";
        var key = (request.IdempotencyKey ?? "").Trim();
        if (key.Length is < 16 or > 100) errors["idempotencyKey"] = "Send an idempotency key of 16 to 100 characters.";
        var owner = string.IsNullOrWhiteSpace(request.CentralUserId) ? null : request.CentralUserId.Trim();
        if (owner is { Length: > 128 }) errors["centralUserId"] = "Invalid user id.";
        if (errors.Count > 0) return BadRequest(new { error = "The payment details are not valid.", errors });

        var existing = await _db.DiracoPayReceipts.AsNoTracking().FirstOrDefaultAsync(r => r.IdempotencyKey == key, ct);
        if (existing is not null)
        {
            // A retry of the same confirmation: same receipt, but never someone else's.
            return existing.CentralUserId == owner ? Ok(ToDto(existing)) : Conflict(new { error = "This idempotency key was already used." });
        }

        var receipt = new DiracoPayReceipt
        {
            Number = NewNumber(),
            CentralUserId = owner,
            AmountMinor = (long)amountMinor,
            Currency = currency,
            Reference = reference,
            PayerName = payerName,
            PayerEmail = payerEmail,
            Note = note.Length == 0 ? null : note,
            Status = DiracoPayReceiptStatus.Test,
            IdempotencyKey = key,
            CreatedAtUtc = DateTime.UtcNow
        };
        _db.DiracoPayReceipts.Add(receipt);
        try
        {
            await _db.SaveChangesAsync(ct);
        }
        catch (DbUpdateException)
        {
            // Two requests with the same key at the same moment: the other one won.
            var winner = await _db.DiracoPayReceipts.AsNoTracking().FirstOrDefaultAsync(r => r.IdempotencyKey == key, ct);
            if (winner is not null && winner.CentralUserId == owner) return Ok(ToDto(winner));
            throw;
        }
        return Ok(ToDto(receipt));
    }

    /// <summary>
    /// One receipt by number. A receipt that belongs to a signed-in payer is only returned with that payer's
    /// <paramref name="centralUserId"/>; a receipt made signed out is returned to whoever holds its number.
    /// </summary>
    [HttpGet("receipts/{number}")]
    public async Task<IActionResult> Get(string number, [FromQuery] string? centralUserId, CancellationToken ct)
    {
        if (KeyProblem() is { } problem) return problem;
        var receipt = await _db.DiracoPayReceipts.AsNoTracking().FirstOrDefaultAsync(r => r.Number == number, ct);
        if (receipt is null || (receipt.CentralUserId is not null && receipt.CentralUserId != centralUserId))
            return NotFound(new { error = "Receipt not found." });
        return Ok(ToDto(receipt));
    }

    /// <summary>The newest receipts of one signed-in payer.</summary>
    [HttpGet("receipts")]
    public async Task<IActionResult> List([FromQuery] string? centralUserId, [FromQuery] int take = 100, CancellationToken ct = default)
    {
        if (KeyProblem() is { } problem) return problem;
        if (string.IsNullOrWhiteSpace(centralUserId)) return BadRequest(new { error = "centralUserId is required." });
        var rows = await _db.DiracoPayReceipts.AsNoTracking()
            .Where(r => r.CentralUserId == centralUserId)
            .OrderByDescending(r => r.CreatedAtUtc)
            .Take(Math.Clamp(take, 1, 500))
            .ToListAsync(ct);
        return Ok(rows.Select(ToDto));
    }

    private IActionResult? KeyProblem()
    {
        var expected = _configuration["DiracoPay:ServiceKey"];
        if (string.IsNullOrEmpty(expected) || expected.Length < 32)
            return StatusCode(StatusCodes.Status503ServiceUnavailable, new { error = "Diraco Pay is not configured on this API." });
        var given = Request.Headers[KeyHeader].FirstOrDefault() ?? "";
        var a = SHA256.HashData(Encoding.UTF8.GetBytes(expected));
        var b = SHA256.HashData(Encoding.UTF8.GetBytes(given));
        return CryptographicOperations.FixedTimeEquals(a, b) ? null : Unauthorized(new { error = "Invalid Diraco Pay key." });
    }

    private static string NewNumber() => "DP-" + Convert.ToHexString(RandomNumberGenerator.GetBytes(5));

    private static ReceiptDto ToDto(DiracoPayReceipt r) => new(
        r.Number, r.AmountMinor / 100m, r.Currency, r.Reference, r.PayerName, r.PayerEmail, r.Note ?? "", r.Status, r.CreatedAtUtc);

    [GeneratedRegex(@"^[A-Za-z0-9][A-Za-z0-9\-_/. ]*$")]
    private static partial Regex ReferencePattern();

    [GeneratedRegex(@"^[^\s@]+@[^\s@]+\.[^\s@]+$")]
    private static partial Regex EmailPattern();
}
