using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.Mvc.ApplicationModels;

namespace CURE.Api;

public sealed class ApiVersionRouteConvention(int version) : IApplicationModelConvention
{
    private readonly string _routePrefix = $"api/v{version}";

    public void Apply(ApplicationModel application)
    {
        foreach (var controller in application.Controllers)
        {
            foreach (var selector in controller.Selectors)
            {
                var prefix = new AttributeRouteModel(new RouteAttribute(_routePrefix));
                selector.AttributeRouteModel = selector.AttributeRouteModel is null
                    ? prefix
                    : AttributeRouteModel.CombineAttributeRouteModel(prefix, selector.AttributeRouteModel);
            }
        }
    }
}
