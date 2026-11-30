using Alafe.Api.Data.Seed;
using Alafe.Api.Extensions;
using Alafe.Api.Middlewares;

var builder = WebApplication.CreateBuilder(args);

builder.Services.AddAlafeCors(builder.Configuration, builder.Environment);
builder.Services.AddAlafeRateLimiting();
builder.Services.AddAlafeApplicationServices(builder.Configuration);
builder.Services.AddAlafeJwtAuthentication(builder.Configuration);

builder.Services.AddControllers();
builder.Services.AddOpenApi();

var app = builder.Build();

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

if (!app.Environment.IsDevelopment())
{
    app.UseHttpsRedirection();
}

app.UseRouting();
app.UseCors(CorsExtensions.PolicyName);
app.UseRateLimiter();

app.UseAuthentication();
app.UseAuthorization();

app.MapControllers();

app.Run();
