using System.Net;
using Microsoft.AspNetCore.HttpOverrides;
using IPNetwork = System.Net.IPNetwork;

namespace Alafe.Api.Extensions;

public static class ReverseProxyExtensions
{
    public static IServiceCollection AddAlafeReverseProxy(this IServiceCollection services, IConfiguration configuration)
    {
        var proxy = configuration.GetSection("ReverseProxy");
        var trustCloudProxy = proxy.GetValue<bool>("TrustSingleHopCloudProxy");
        var forwardLimit = proxy.GetValue("ForwardLimit", 1);
        if (forwardLimit < 1)
            throw new InvalidOperationException("ReverseProxy:ForwardLimit debe ser mayor que cero.");

        var proxies = (proxy.GetSection("KnownProxies").Get<string[]>() ?? []).Select(IPAddress.Parse).ToArray();
        var networks = (proxy.GetSection("KnownNetworks").Get<string[]>() ?? []).Select(IPNetwork.Parse).ToArray();

        // Post-configuration keeps hosting defaults from implicitly broadening proxy trust.
        return services.PostConfigure<ForwardedHeadersOptions>(options =>
        {
            options.ForwardedHeaders = ForwardedHeaders.XForwardedFor | ForwardedHeaders.XForwardedProto;
            options.ForwardLimit = trustCloudProxy ? 1 : forwardLimit;
            if (trustCloudProxy)
            {
                options.KnownIPNetworks.Clear();
                options.KnownProxies.Clear();
                return;
            }

            if (!options.KnownProxies.Contains(IPAddress.IPv6Loopback)) options.KnownProxies.Add(IPAddress.IPv6Loopback);
            var loopback = new IPNetwork(IPAddress.Loopback, 8);
            if (!options.KnownIPNetworks.Contains(loopback)) options.KnownIPNetworks.Add(loopback);
            foreach (var address in proxies) options.KnownProxies.Add(address);
            foreach (var network in networks) options.KnownIPNetworks.Add(network);
        });
    }
}
