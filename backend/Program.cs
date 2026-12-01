using Alafe.Api.Data.Seed;
using Alafe.Api.Extensions;
using Alafe.Api.Middlewares;
using Microsoft.AspNetCore.HttpOverrides;

var builder = WebApplication.CreateBuilder(args);

builder.Services.Configure<ForwardedHeadersOptions>(options =>
{
    options.ForwardedHeaders = ForwardedHeaders.XForwardedFor | ForwardedHeaders.XForwardedProto;
    options.KnownIPNetworks.Clear();
    options.KnownProxies.Clear();
    options.ForwardLimit = 2;
});

builder.Services.AddAlafeCors(builder.Configuration, builder.Environment);
builder.Services.AddAlafeRateLimiting();
builder.Services.AddAlafeApplicationServices(builder.Configuration);
builder.Services.AddAlafeJwtAuthentication(builder.Configuration);

builder.Services.AddControllers();
builder.Services.AddOpenApi();

if (string.IsNullOrWhiteSpace(Environment.GetEnvironmentVariable("ASPNETCORE_URLS"))
    && int.TryParse(Environment.GetEnvironmentVariable("PORT"), out var port)
    && port is >= 1 and <= 65535)
{
    builder.WebHost.UseUrls($"http://0.0.0.0:{port}");
}

var app = builder.Build();

app.UseForwardedHeaders();

if (app.Environment.IsDevelopment())
{
    await using var scope = app.Services.CreateAsyncScope();
    var seeder = scope.ServiceProvider.GetRequiredService<DatabaseSeeder>();
    await seeder.SeedAsync(development: true);
}

app.UseMiddleware<ExceptionMiddleware>();
app.UseAlafeStatusCodeProblemDetails();

if (app.Environment.IsDevelopment())
{
    app.MapOpenApi();
}

app.UseWhen(
    context => !app.Environment.IsDevelopment()
        && !context.Request.Path.Equals("/api/health", StringComparison.OrdinalIgnoreCase),
    branch => branch.UseHttpsRedirection());

app.UseDefaultFiles();
app.UseStaticFiles();

app.UseRouting();
app.UseCors(CorsExtensions.PolicyName);
app.UseRateLimiter();

app.UseAuthentication();
app.UseAuthorization();

app.MapControllers();
app.MapFallback("/api/{**slug}", () => Results.NotFound());
app.MapFallbackToFile("index.html");

app.Run();
