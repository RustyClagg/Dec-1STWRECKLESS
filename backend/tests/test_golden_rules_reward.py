"""Tests for the Golden Rules reward: 1 month of free Premium, once per device."""
from datetime import datetime, timedelta

import pytest
from httpx import ASGITransport, AsyncClient

import server

ALL_RULES = sorted(server.GOLDEN_RULE_IDS)


def client_for(app):
    return AsyncClient(transport=ASGITransport(app=app), base_url="http://test")


async def claim(app, device_id, rules=ALL_RULES):
    async with client_for(app) as client:
        return await client.post(
            "/api/rewards/golden-rules",
            json={"device_id": device_id, "locked_rule_ids": rules},
        )


async def status(app, device_id):
    async with client_for(app) as client:
        resp = await client.get(f"/api/subscription/status/{device_id}")
        assert resp.status_code == 200, resp.text
        return resp.json()


@pytest.mark.asyncio
async def test_grants_30_days_and_unlocks_premium(app):
    resp = await claim(app, "dev-1")
    assert resp.status_code == 200, resp.text
    body = resp.json()
    assert body["granted"] is True
    expires = datetime.fromisoformat(body["expires_at"])
    assert timedelta(days=29, hours=23) < expires - datetime.utcnow() <= timedelta(days=30)

    st = await status(app, "dev-1")
    assert st["is_active"] is True


@pytest.mark.asyncio
async def test_only_once_per_device(app):
    first = await claim(app, "dev-2")
    second = await claim(app, "dev-2")
    assert first.json()["granted"] is True
    body = second.json()
    assert body["granted"] is False
    assert body["already_claimed"] is True
    # Mongo stores milliseconds, so compare to the second.
    assert body["expires_at"][:19] == first.json()["expires_at"][:19]


@pytest.mark.asyncio
async def test_rejects_when_rules_missing(app):
    resp = await claim(app, "dev-3", ALL_RULES[:9])
    assert resp.status_code == 400
    assert "1 to go" in resp.json()["detail"]
    st = await status(app, "dev-3")
    assert st["is_active"] is False


@pytest.mark.asyncio
async def test_rejects_blank_device(app):
    resp = await claim(app, "   ")
    assert resp.status_code == 400


@pytest.mark.asyncio
async def test_stacks_on_top_of_active_access(app, db):
    now = datetime.utcnow()
    await db.subscriptions.insert_one(
        {"device_id": "dev-4", "is_active": True, "is_trial": True, "trial_used": True,
         "expires_at": now + timedelta(days=3), "trial_ends_at": now + timedelta(days=3)}
    )
    resp = await claim(app, "dev-4")
    expires = datetime.fromisoformat(resp.json()["expires_at"])
    assert expires - now >= timedelta(days=32, hours=23)
    assert await db.subscriptions.count_documents({"device_id": "dev-4"}) == 1
