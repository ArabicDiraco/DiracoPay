using System.Net;
using System.Net.Http.Json;
using System.Text.Json.Nodes;
using FluentAssertions;
using Microsoft.AspNetCore.Hosting;
using Microsoft.Extensions.Configuration;
using Xunit;

namespace ArabicDiraco.IntegrationTests;

public sealed class DiracoPayWebApplicationFactory : CustomWebApplicationFactory
{
    public const string Key = "test-diraco-pay-service-key-0123456789abcdef";

    protected override void ConfigureWebHost(IWebHostBuilder builder)
    {
        base.ConfigureWebHost(builder);
        builder.ConfigureAppConfiguration((_, config) =>
            config.AddInMemoryCollection(new Dictionary<string, string?> { ["DiracoPay:ServiceKey"] = Key }));
    }
}

public class DiracoPayIntegrationTests : IClassFixture<DiracoPayWebApplicationFactory>
{
    private readonly DiracoPayWebApplicationFactory _factory;

    public DiracoPayIntegrationTests(DiracoPayWebApplicationFactory factory) => _factory = factory;

    private HttpClient Client(string? key = DiracoPayWebApplicationFactory.Key)
    {
        var client = _factory.CreateClient();
        if (key is not null) client.DefaultRequestHeaders.Add("X-Diraco-Pay-Key", key);
        return client;
    }

    private static object Body(string idem, string? user = "central-user-1", decimal amount = 250.50m, string reference = "INV-2026-001") => new
    {
        amount,
        currency = "EUR",
        reference,
        payerName = "Example Trading LLC",
        payerEmail = "billing@example.com",
        note = "December invoice",
        centralUserId = user,
        idempotencyKey = idem
    };

    [Fact]
    public async Task Without_or_with_a_wrong_key_nothing_is_served()
    {
        (await Client(null).GetAsync("/api/v1/diraco-pay/receipts?centralUserId=x")).StatusCode.Should().Be(HttpStatusCode.Unauthorized);
        (await Client("wrong").PostAsJsonAsync("/api/v1/diraco-pay/receipts", Body(Guid.NewGuid().ToString("N"))))
            .StatusCode.Should().Be(HttpStatusCode.Unauthorized);
    }

    [Fact]
    public async Task Without_a_configured_key_the_api_says_it_is_not_configured()
    {
        using var plain = new CustomWebApplicationFactory();
        var client = plain.CreateClient();
        client.DefaultRequestHeaders.Add("X-Diraco-Pay-Key", DiracoPayWebApplicationFactory.Key);
        (await client.GetAsync("/api/v1/diraco-pay/receipts?centralUserId=x")).StatusCode.Should().Be(HttpStatusCode.ServiceUnavailable);
    }

    [Fact]
    public async Task A_confirmed_payment_becomes_a_test_receipt_and_a_retry_returns_the_same_one()
    {
        var client = Client();
        var idem = Guid.NewGuid().ToString("N");
        var first = await client.PostAsJsonAsync("/api/v1/diraco-pay/receipts", Body(idem));
        first.StatusCode.Should().Be(HttpStatusCode.OK);
        var receipt = JsonNode.Parse(await first.Content.ReadAsStringAsync())!;
        receipt["id"]!.GetValue<string>().Should().MatchRegex("^DP-[0-9A-F]{10}$");
        receipt["amount"]!.GetValue<decimal>().Should().Be(250.50m);
        receipt["status"]!.GetValue<string>().Should().Be("test");

        var again = JsonNode.Parse(await (await client.PostAsJsonAsync("/api/v1/diraco-pay/receipts", Body(idem))).Content.ReadAsStringAsync())!;
        again["id"]!.GetValue<string>().Should().Be(receipt["id"]!.GetValue<string>());

        // Someone else can't reuse the key to read this receipt.
        (await client.PostAsJsonAsync("/api/v1/diraco-pay/receipts", Body(idem, user: "central-user-2"))).StatusCode.Should().Be(HttpStatusCode.Conflict);
    }

    [Fact]
    public async Task A_receipt_is_only_shown_to_its_owner_and_listed_for_them()
    {
        var client = Client();
        var owner = "owner-" + Guid.NewGuid().ToString("N");
        var made = JsonNode.Parse(await (await client.PostAsJsonAsync("/api/v1/diraco-pay/receipts", Body(Guid.NewGuid().ToString("N"), owner))).Content.ReadAsStringAsync())!;
        var number = made["id"]!.GetValue<string>();

        (await client.GetAsync($"/api/v1/diraco-pay/receipts/{number}?centralUserId={owner}")).StatusCode.Should().Be(HttpStatusCode.OK);
        (await client.GetAsync($"/api/v1/diraco-pay/receipts/{number}?centralUserId=someone-else")).StatusCode.Should().Be(HttpStatusCode.NotFound);
        (await client.GetAsync($"/api/v1/diraco-pay/receipts/{number}")).StatusCode.Should().Be(HttpStatusCode.NotFound);

        var list = JsonNode.Parse(await client.GetStringAsync($"/api/v1/diraco-pay/receipts?centralUserId={owner}"))!.AsArray();
        list.Select(r => r!["id"]!.GetValue<string>()).Should().Equal(number);
    }

    [Fact]
    public async Task A_receipt_made_signed_out_is_shown_by_its_number()
    {
        var client = Client();
        var made = JsonNode.Parse(await (await client.PostAsJsonAsync("/api/v1/diraco-pay/receipts", Body(Guid.NewGuid().ToString("N"), user: null))).Content.ReadAsStringAsync())!;
        (await client.GetAsync($"/api/v1/diraco-pay/receipts/{made["id"]!.GetValue<string>()}")).StatusCode.Should().Be(HttpStatusCode.OK);
    }

    [Theory]
    [InlineData(0.5, "INV-1")]
    [InlineData(10.123, "INV-1")]
    [InlineData(2_000_000, "INV-1")]
    [InlineData(10, "")]
    [InlineData(10, "<script>")]
    public async Task Invalid_details_are_refused(double amount, string reference)
    {
        var response = await Client().PostAsJsonAsync("/api/v1/diraco-pay/receipts", Body(Guid.NewGuid().ToString("N"), amount: (decimal)amount, reference: reference));
        response.StatusCode.Should().Be(HttpStatusCode.BadRequest);
    }
}
