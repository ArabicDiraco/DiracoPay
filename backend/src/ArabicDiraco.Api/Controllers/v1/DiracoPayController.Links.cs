using Microsoft.AspNetCore.Mvc;
using ArabicDiraco.Application.Banking;

namespace ArabicDiraco.Api.Controllers.v1;

/// <summary>
/// Payment links on Diraco Pay: a payer opens <c>pay.diraco.com/l/{code}</c> and pays a business. Only the Pay site's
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
}
