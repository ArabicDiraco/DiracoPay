using Microsoft.AspNetCore.Mvc;
using ArabicDiraco.Application.Banking;

namespace ArabicDiraco.Api.Controllers.v1;

/// <summary>
/// Payment links on Diraco Pay: a payer opens the link on Diraco Diro, the checkout (<c>{DIRO_URL}/l/{code}</c>), and pays a business. Only the Pay and Diro sites'
/// server calls these, with the shared key. The payer sees the business's display name and the link, never its account.
/// Sandbox: paying is simulated and no card details are asked for.
/// </summary>
public partial class DiracoPayController
{
    [HttpGet("links/{code}")]
    [TypeFilter(typeof(CmsExceptionFilter))]
    public async Task<IActionResult> Link(string code, [FromServices] BankingService banking, CancellationToken ct)
    {
        if (KeyProblem() is { } problem) return problem;
        return Ok(await banking.PublicLinkAsync(code, ct));
    }

    [HttpPost("links/{code}/pay")]
    [TypeFilter(typeof(CmsExceptionFilter))]
    public async Task<IActionResult> PayLink(string code, [FromBody] BankLinkPayInput input, [FromServices] BankingService banking, CancellationToken ct)
    {
        if (KeyProblem() is { } problem) return problem;
        return StatusCode(StatusCodes.Status201Created, await banking.PayLinkAsync(code, input, ct));
    }

    /// <summary>
    /// Webhooks from the self-hosted Hyperswitch switch. Hyperswitch calls this directly, so there is no Pay site key: the
    /// body must carry Hyperswitch's HMAC-SHA512 signature. 404 when Hyperswitch isn't switched on.
    /// </summary>
    [HttpPost("webhooks/hyperswitch")]
    [TypeFilter(typeof(CmsExceptionFilter))]
    [RequestSizeLimit(256 * 1024)]
    public async Task<IActionResult> HyperswitchWebhook([FromServices] BankingService banking, CancellationToken ct)
    {
        using var buffer = new MemoryStream();
        await Request.Body.CopyToAsync(buffer, ct);
        var outcome = await banking.HandleHyperswitchWebhookAsync(buffer.ToArray(), Request.Headers[HyperswitchWebhooks.SignatureHeader].FirstOrDefault(), ct);
        return Ok(new { received = true, outcome });
    }
}
