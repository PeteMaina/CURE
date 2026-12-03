using System.Reflection;
using CURE.Api;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.Mvc.ApplicationModels;
using Xunit;

namespace CURE.Integration.Tests;

public sealed class ApiVersionRouteConventionTests
{
    [Fact]
    public void PrefixesControllerRouteWithConfiguredApiVersion()
    {
        var application = new ApplicationModel();
        var controller = CreateController();
        controller.Selectors.Single().AttributeRouteModel =
            new AttributeRouteModel(new RouteAttribute("inbox"));
        application.Controllers.Add(controller);

        new ApiVersionRouteConvention(7).Apply(application);

        Assert.Equal("api/v7/inbox", controller.Selectors.Single().AttributeRouteModel?.Template);
    }

    [Fact]
    public void PrefixesControllersWithoutAControllerRoute()
    {
        var application = new ApplicationModel();
        var controller = CreateController();
        application.Controllers.Add(controller);

        new ApiVersionRouteConvention(7).Apply(application);

        Assert.Equal("api/v7", controller.Selectors.Single().AttributeRouteModel?.Template);
    }

    private static ControllerModel CreateController()
    {
        var controller = new ControllerModel(
            typeof(RouteTestController).GetTypeInfo(),
            Array.Empty<object>());
        controller.Selectors.Clear();
        controller.Selectors.Add(new SelectorModel());
        return controller;
    }

    private sealed class RouteTestController : ControllerBase
    {
    }
}
