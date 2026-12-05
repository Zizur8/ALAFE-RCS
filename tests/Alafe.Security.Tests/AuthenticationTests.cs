using System.Net;
using System.Security.Cryptography;
using System.Text.Json;
using Alafe.Api.Controllers;
using Alafe.Api.DTOs.Auth;
using Alafe.Api.Extensions;
using Alafe.Api.Models;
using Alafe.Api.Security;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.HttpOverrides;
using Microsoft.AspNetCore.Mvc;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Options;

namespace Alafe.Security.Tests;

public sealed class AuthenticationTests
{
    [Theory]
    [InlineData(1, 1, true)]
    [InlineData(1, 2, false)]
    [InlineData(0, 1, false)]
    [InlineData(0, 0, false)]
    public void RefreshRequiresTheCurrentPositiveVersion(int stored, int current, bool expected)
    {
        var refresh = new RefreshToken { TokenVersion = stored };
        Assert.Equal(expected, refresh.MatchesVersion(new Usuario { TokenVersion = current }));
    }

    [Theory]
    [InlineData("short")]
    [InlineData("CHANGE_ME_WITH_A_RANDOM_KEY_OF_AT_LEAST_32_BYTES")]
    [InlineData("aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa")]
    [InlineData("abcdefghabcdefghabcdefghabcdefgh")]
    public void StartupRejectsWeakKeysOutsideUnitTests(string key)
    {
        var builder = WebApplication.CreateBuilder(new WebApplicationOptions { EnvironmentName = "Production" });
        var config = JwtConfiguration(key);
        Assert.Throws<InvalidOperationException>(() => builder.Services.AddAlafeJwtAuthentication(config, builder.Environment));
    }

    [Fact]
    public void StartupAcceptsRandomSigningMaterial()
    {
        var builder = WebApplication.CreateBuilder(new WebApplicationOptions { EnvironmentName = "Production" });
        builder.Services.AddAlafeJwtAuthentication(JwtConfiguration(Convert.ToHexString(RandomNumberGenerator.GetBytes(32))), builder.Environment);
    }

    [Fact]
    public void ProxyDefaultsToLoopbackAndOneHop()
    {
        var options = ProxyConfiguration([]);
        Assert.Equal(1, options.ForwardLimit);
        Assert.All(options.KnownProxies, address => Assert.True(IPAddress.IsLoopback(address)));
        Assert.NotEmpty(options.KnownIPNetworks);
        Assert.All(options.KnownIPNetworks, network => Assert.True(IPAddress.IsLoopback(network.BaseAddress)));
    }

    [Fact]
    public void ProxyRespectsExplicitNetworksAndSingleHopCloudMode()
    {
        var approved = ProxyConfiguration(new Dictionary<string, string?>
        {
            ["ReverseProxy:ForwardLimit"] = "2",
            ["ReverseProxy:KnownProxies:0"] = "192.0.2.42",
            ["ReverseProxy:KnownNetworks:0"] = "198.51.100.0/24"
        });
        Assert.Equal(2, approved.ForwardLimit);
        Assert.Contains(IPAddress.Parse("192.0.2.42"), approved.KnownProxies);
        Assert.Contains(System.Net.IPNetwork.Parse("198.51.100.0/24"), approved.KnownIPNetworks);

        var cloud = ProxyConfiguration(new Dictionary<string, string?>
        {
            ["ReverseProxy:TrustSingleHopCloudProxy"] = "true",
            ["ReverseProxy:ForwardLimit"] = "3"
        });
        Assert.Equal(1, cloud.ForwardLimit);
        Assert.Empty(cloud.KnownProxies);
        Assert.Empty(cloud.KnownIPNetworks);
    }

    [Fact]
    public async Task LoginLimiterSharesTheNormalizedBucketAndReturnsProblemDetails()
    {
        using var limiter = new LoginAccountRateLimiter();
        for (var i = 0; i < 24; i++)
        {
            using var allowed = limiter.AttemptAcquire("  Team@Example.test  ");
            Assert.True(allowed.IsAcquired);
        }
        using var other = limiter.AttemptAcquire("another@example.test");
        Assert.True(other.IsAcquired);

        var context = new DefaultHttpContext();
        context.Request.Path = "/api/auth/login";
        using var body = new MemoryStream();
        context.Response.Body = body;
        var controller = new AuthController(null!, null!, limiter) { ControllerContext = new ControllerContext { HttpContext = context } };
        await controller.Login(new LoginRequest { Correo = "team@example.test" }, CancellationToken.None);
        Assert.Equal(StatusCodes.Status429TooManyRequests, context.Response.StatusCode);
        Assert.Equal("application/problem+json", context.Response.ContentType);
        Assert.Equal("120", context.Response.Headers.RetryAfter.ToString());
        body.Position = 0;
        using var problem = await JsonDocument.ParseAsync(body);
        Assert.Equal("RATE_LIMITED", problem.RootElement.GetProperty("code").GetString());
    }

    private static IConfiguration JwtConfiguration(string key) => new ConfigurationBuilder().AddInMemoryCollection(new Dictionary<string, string?>
    {
        ["Jwt:Key"] = key,
        ["Jwt:Issuer"] = "example.test",
        ["Jwt:Audience"] = "example.test"
    }).Build();

    private static ForwardedHeadersOptions ProxyConfiguration(IEnumerable<KeyValuePair<string, string?>> values)
    {
        var services = new ServiceCollection();
        services.AddAlafeReverseProxy(new ConfigurationBuilder().AddInMemoryCollection(values).Build());
        using var provider = services.BuildServiceProvider();
        return provider.GetRequiredService<IOptions<ForwardedHeadersOptions>>().Value;
    }
}
