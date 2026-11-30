import json

import pytest
from httpx import ASGITransport, AsyncClient


def _jump_input(**overrides):
    return {
        "ramp_height": 4,
        "ramp_angle": 30,
        "gap_distance": 20,
        "bike_weight": 250,
        "rider_weight": 180,
        "landing_height": 3,
        "unit_system": "imperial",
        **overrides,
    }


@pytest.mark.asyncio
async def test_metric_calculation_converts_bike_and_rider_weight_to_pounds(app):
    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://test") as client:
        response = await client.post(
            "/api/calculate-jump",
            json={
                "ramp_height": 2,
                "ramp_angle": 30,
                "gap_distance": 15,
                "bike_weight": 100,
                "rider_weight": 75,
                "landing_height": 0,
                "unit_system": "metric",
            },
        )

    assert response.status_code == 200, response.text
    result = response.json()
    assert result["total_weight_lbs"] == pytest.approx(175 * 2.20462, abs=0.01)
    assert result["total_weight_kg"] == pytest.approx(175, abs=0.01)


@pytest.mark.asyncio
async def test_metric_and_imperial_equivalents_produce_matching_speeds(app):
    transport = ASGITransport(app=app)
    imperial_input = _jump_input()
    metric_input = {
        "ramp_height": imperial_input["ramp_height"] * 0.3048,
        "ramp_angle": imperial_input["ramp_angle"],
        "gap_distance": imperial_input["gap_distance"] * 0.3048,
        "bike_weight": imperial_input["bike_weight"] / 2.20462,
        "rider_weight": imperial_input["rider_weight"] / 2.20462,
        "landing_height": imperial_input["landing_height"] * 0.3048,
        "unit_system": "metric",
    }

    async with AsyncClient(transport=transport, base_url="http://test") as client:
        imperial_response = await client.post("/api/calculate-jump", json=imperial_input)
        metric_response = await client.post("/api/calculate-jump", json=metric_input)

    assert imperial_response.status_code == 200, imperial_response.text
    assert metric_response.status_code == 200, metric_response.text
    imperial_result = imperial_response.json()
    metric_result = metric_response.json()

    for field in (
        "required_speed_fps",
        "required_speed_mph",
        "required_speed_kph",
        "safety_speed_mph",
        "safety_speed_kph",
        "landing_velocity_mph",
        "landing_velocity_kph",
    ):
        assert metric_result[field] == pytest.approx(imperial_result[field], abs=0.02)


@pytest.mark.asyncio
@pytest.mark.parametrize(
    "overrides",
    [
        {"ramp_angle": 0},
        {"ramp_angle": 90},
        {"ramp_angle": float("nan")},
        {"ramp_angle": float("inf")},
        {"gap_distance": 0},
        {"gap_distance": float("nan")},
        {"gap_distance": float("inf")},
        {"ramp_height": -1},
        {"ramp_height": float("nan")},
        {"landing_height": float("inf")},
        {"bike_weight": float("inf")},
        {"rider_weight": float("nan")},
        {"unit_system": "yards"},
    ],
)
async def test_invalid_jump_inputs_are_rejected(app, overrides):
    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://test") as client:
        response = await client.post(
            "/api/calculate-jump",
            content=json.dumps(_jump_input(**overrides), allow_nan=True),
            headers={"content-type": "application/json"},
        )

    assert response.status_code in (400, 422), response.text


@pytest.mark.asyncio
async def test_unreachable_elevated_landing_is_rejected(app):
    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://test") as client:
        response = await client.post(
            "/api/calculate-jump",
            json=_jump_input(ramp_angle=30, gap_distance=10, landing_height=6),
        )

    assert response.status_code == 400
    assert "unreachable" in response.json()["detail"].lower()


@pytest.mark.asyncio
async def test_trajectory_endpoint_matches_landing_height_difference(app):
    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://test") as client:
        response = await client.post(
            "/api/calculate-jump",
            json=_jump_input(ramp_angle=30, gap_distance=20, landing_height=3),
        )

    assert response.status_code == 200, response.text
    result = response.json()
    assert result["trajectory_points"][-1]["x"] == pytest.approx(20, abs=0.01)
    assert result["trajectory_points"][-1]["y"] == pytest.approx(3, abs=0.01)
