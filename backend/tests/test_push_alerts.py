"""Tests for push-token registration and Expo push delivery of nearby-rider alerts.

The Expo Push API is never called for real: the autouse ``expo_push`` fixture in
conftest.py swaps server.EXPO_HTTP_TRANSPORT for an httpx.MockTransport.
"""
from datetime import datetime, timedelta

import pytest
from httpx import ASGITransport, AsyncClient

import server

# Sender in Lake Isabella, CA area.
CRASH = {"latitude": 35.6400, "longitude": -118.4700}
# 1 degree of latitude is ~69 miles.
RIDER_1MI = {"latitude": 35.6400 + (1.0 / 69.0), "longitude": -118.4700}
RIDER_4_9MI = {"latitude": 35.6400 + (4.9 / 69.0), "longitude": -118.4700}
RIDER_5_1MI = {"latitude": 35.6400 + (5.1 / 69.0), "longitude": -118.4700}
RIDER_FAR = {"latitude": 36.5, "longitude": -118.4700}


def client_for(app):
    return AsyncClient(transport=ASGITransport(app=app), base_url="http://test")


def push_token_for(device_id):
    return f"ExponentPushToken[{device_id}]"


async def enroll(app, device_id, token, location, receive=True):
    async with client_for(app) as client:
        resp = await client.post(
            f"/api/emergency/settings/{device_id}",
            headers={"X-Device-Token": token},
            json={"location_sharing_enabled": True, "allow_notifications": True, "location": location},
        )
        assert resp.status_code == 200, resp.text
        if receive:
            resp = await client.post(
                f"/api/emergency/push-token/{device_id}",
                headers={"X-Device-Token": token},
                json={"push_token": push_token_for(device_id)},
            )
            assert resp.status_code == 200, resp.text
    return resp.json()


async def send_alert(app, device_id, token, location=CRASH, severity=None):
    payload = {"emergency_device_id": device_id, "location": location}
    if severity:
        payload["severity"] = severity
    async with client_for(app) as client:
        return await client.post(
            "/api/emergency/alert-nearby-riders",
            headers={"X-Device-Token": token},
            json=payload,
        )


# ---------------------------------------------------------------------------
# Token registration auth
# ---------------------------------------------------------------------------

async def test_register_push_token_requires_enrollment(app, db):
    async with client_for(app) as client:
        resp = await client.post(
            "/api/emergency/push-token/emg-never-enrolled",
            headers={"X-Device-Token": "whatever"},
            json={"push_token": "ExponentPushToken[abc]"},
        )
    assert resp.status_code == 401
    assert await db.emergency_settings.find_one({"emergency_device_id": "emg-never-enrolled"}) is None


async def test_register_push_token_rejects_wrong_or_missing_device_token(app, db):
    await enroll(app, "emg-auth", "right-token", CRASH, receive=False)
    async with client_for(app) as client:
        wrong = await client.post(
            "/api/emergency/push-token/emg-auth",
            headers={"X-Device-Token": "wrong-token"},
            json={"push_token": "ExponentPushToken[hijack]"},
        )
        missing = await client.post(
            "/api/emergency/push-token/emg-auth",
            json={"push_token": "ExponentPushToken[hijack]"},
        )
    assert wrong.status_code == 401
    assert missing.status_code == 401
    doc = await db.emergency_settings.find_one({"emergency_device_id": "emg-auth"})
    assert doc.get("push_token") is None


async def test_register_push_token_success_never_leaks_token(app, db):
    body = await enroll(app, "emg-reg", "tok-reg", CRASH)
    assert body["push_registered"] is True
    assert "push_token" not in body
    assert push_token_for("emg-reg") not in str(body.values())
    doc = await db.emergency_settings.find_one({"emergency_device_id": "emg-reg"})
    assert doc["push_token"] == push_token_for("emg-reg")


async def test_register_push_token_rejects_non_expo_token(app):
    await enroll(app, "emg-bad-format", "tok", CRASH, receive=False)
    async with client_for(app) as client:
        resp = await client.post(
            "/api/emergency/push-token/emg-bad-format",
            headers={"X-Device-Token": "tok"},
            json={"push_token": "not-a-token"},
        )
    assert resp.status_code == 422


async def test_clearing_push_token_stops_alerts(app, db, expo_push):
    await enroll(app, "emg-sender-c", "tok-s", CRASH)
    await enroll(app, "emg-opt-out", "tok-o", RIDER_1MI)
    async with client_for(app) as client:
        resp = await client.post(
            "/api/emergency/push-token/emg-opt-out",
            headers={"X-Device-Token": "tok-o"},
            json={"push_token": None},
        )
    assert resp.status_code == 200
    assert resp.json()["push_registered"] is False

    alert = await send_alert(app, "emg-sender-c", "tok-s")
    assert alert.json()["alerted_count"] == 0
    assert expo_push.send_batches == []


async def test_same_push_token_moves_to_new_device_id(app, db):
    """A reinstall gets a new emergency_device_id but keeps the phone's push token; the old
    row must lose it so the phone is never alerted twice."""
    await enroll(app, "emg-old-install", "tok-old", RIDER_1MI)
    await enroll(app, "emg-new-install", "tok-new", RIDER_1MI, receive=False)
    async with client_for(app) as client:
        resp = await client.post(
            "/api/emergency/push-token/emg-new-install",
            headers={"X-Device-Token": "tok-new"},
            json={"push_token": push_token_for("emg-old-install")},
        )
    assert resp.status_code == 200
    old = await db.emergency_settings.find_one({"emergency_device_id": "emg-old-install"})
    assert old.get("push_token") is None


# ---------------------------------------------------------------------------
# Distance filtering
# ---------------------------------------------------------------------------

async def test_only_riders_within_five_miles_are_notified(app, expo_push):
    await enroll(app, "emg-sender", "tok-sender", CRASH)
    await enroll(app, "emg-1mi", "tok-1", RIDER_1MI)
    await enroll(app, "emg-4-9mi", "tok-49", RIDER_4_9MI)
    await enroll(app, "emg-5-1mi", "tok-51", RIDER_5_1MI)
    await enroll(app, "emg-far", "tok-far", RIDER_FAR)
    await enroll(app, "emg-no-token", "tok-nt", RIDER_1MI, receive=False)

    resp = await send_alert(app, "emg-sender", "tok-sender", severity="injured")
    assert resp.status_code == 200, resp.text
    body = resp.json()

    notified = sorted(m["to"] for m in expo_push.sent_messages)
    assert notified == sorted([push_token_for("emg-1mi"), push_token_for("emg-4-9mi")])
    # The sender is never alerted about their own crash.
    assert push_token_for("emg-sender") not in notified
    assert body["alerted_count"] == 2
    assert body["success"] is True
    assert body["message"].startswith("Alert sent to 2 nearby riders")


def test_haversine_matches_known_distance():
    # ~1 degree of latitude ~= 69 miles.
    assert server.haversine_distance_miles(35.0, -118.0, 36.0, -118.0) == pytest.approx(69.1, abs=0.2)
    assert server.haversine_distance_miles(*CRASH.values(), *RIDER_4_9MI.values()) < 5.0
    assert server.haversine_distance_miles(*CRASH.values(), *RIDER_5_1MI.values()) > 5.0


async def test_stale_locations_are_skipped(app, db, expo_push):
    await enroll(app, "emg-sender-st", "tok-s", CRASH)
    await enroll(app, "emg-fresh", "tok-f", RIDER_1MI)
    await enroll(app, "emg-stale", "tok-st", RIDER_1MI)
    await db.emergency_settings.update_one(
        {"emergency_device_id": "emg-stale"},
        {"$set": {"location_updated_at": datetime.utcnow() - timedelta(hours=25)}},
    )

    resp = await send_alert(app, "emg-sender-st", "tok-s")
    assert resp.json()["alerted_count"] == 1
    assert [m["to"] for m in expo_push.sent_messages] == [push_token_for("emg-fresh")]


# ---------------------------------------------------------------------------
# Expo call: payload, batching, true count, DeviceNotRegistered
# ---------------------------------------------------------------------------

async def test_message_payload_by_severity(app, expo_push):
    await enroll(app, "emg-sev-sender", "tok-s", CRASH)
    await enroll(app, "emg-sev-rider", "tok-r", RIDER_1MI)

    await send_alert(app, "emg-sev-sender", "tok-s", severity="injured")
    hurt = expo_push.sent_messages[-1]
    assert hurt["title"] == "Rider needs help nearby"
    assert hurt["channelId"] == "rider-alerts"
    assert hurt["sound"] == "default"
    assert hurt["priority"] == "high"
    data = hurt["data"]
    assert data["type"] == "rider_alert"
    assert data["severity"] == "injured"
    assert data["distance_miles"] == pytest.approx(1.0, abs=0.1)
    assert data["latitude"] == round(CRASH["latitude"], 3)
    assert data["longitude"] == round(CRASH["longitude"], 3)
    assert data["sent_at"].endswith("Z")
    assert data["alert_id"]

    # Skip the cooldown and send the other severity.
    await server.db.emergency_alert_cooldowns.delete_many({})
    await send_alert(app, "emg-sev-sender", "tok-s", severity="check_on_me")
    ok = expo_push.sent_messages[-1]
    assert ok["title"] == "Rider down nearby"
    assert ok["data"]["severity"] == "check_on_me"


async def test_count_is_only_accepted_tickets(app, db, expo_push):
    await enroll(app, "emg-count-sender", "tok-s", CRASH)
    await enroll(app, "emg-good", "tok-g", RIDER_1MI)
    await enroll(app, "emg-gone", "tok-gone", RIDER_1MI)

    def ticket_for(message):
        if message["to"] == push_token_for("emg-gone"):
            return {
                "status": "error",
                "message": "not registered",
                "details": {"error": "DeviceNotRegistered"},
            }
        return {"status": "ok", "id": "t-good"}

    expo_push.ticket_for = ticket_for
    resp = await send_alert(app, "emg-count-sender", "tok-s")
    body = resp.json()
    assert body["alerted_count"] == 1
    assert body["message"].startswith("Alert sent to 1 nearby rider.")

    # DeviceNotRegistered on the ticket clears that token immediately.
    gone = await db.emergency_settings.find_one({"emergency_device_id": "emg-gone"})
    assert gone.get("push_token") is None
    good = await db.emergency_settings.find_one({"emergency_device_id": "emg-good"})
    assert good["push_token"] == push_token_for("emg-good")


async def test_device_not_registered_receipt_clears_token(app, db, expo_push):
    await enroll(app, "emg-rcpt-sender", "tok-s", CRASH)
    await enroll(app, "emg-rcpt-rider", "tok-r", RIDER_1MI)
    resp = await send_alert(app, "emg-rcpt-sender", "tok-s")
    assert resp.json()["alerted_count"] == 1

    pending = await db.push_receipts_pending.find({}).to_list(10)
    assert len(pending) == 1
    ticket_id = pending[0]["ticket_id"]

    expo_push.receipts = {
        ticket_id: {"status": "error", "message": "gone", "details": {"error": "DeviceNotRegistered"}}
    }
    cleared = await server.process_pending_push_receipts(min_age_seconds=0)
    assert cleared == 1
    assert expo_push.receipt_requests == [{"ids": [ticket_id]}]
    rider = await db.emergency_settings.find_one({"emergency_device_id": "emg-rcpt-rider"})
    assert rider.get("push_token") is None
    assert await db.push_receipts_pending.count_documents({}) == 0


async def test_messages_are_sent_in_batches_of_100(app, db, expo_push):
    await enroll(app, "emg-batch-sender", "tok-s", CRASH)
    now = datetime.utcnow()
    await db.emergency_settings.insert_many(
        [
            {
                "emergency_device_id": f"emg-batch-{i}",
                "token_hash": "x",
                "location_sharing_enabled": True,
                "allow_notifications": True,
                "alert_cooldown_ms": 300000,
                "last_known_location": RIDER_1MI,
                "location_updated_at": now,
                "push_token": push_token_for(f"batch-{i}"),
            }
            for i in range(230)
        ]
    )

    resp = await send_alert(app, "emg-batch-sender", "tok-s")
    assert resp.json()["alerted_count"] == 230
    assert [len(batch) for batch in expo_push.send_batches] == [100, 100, 30]


async def test_push_service_down_reports_zero_and_keeps_cooldown(app, monkeypatch):
    import httpx

    def down(request):
        return httpx.Response(503)

    monkeypatch.setattr(server, "EXPO_HTTP_TRANSPORT", httpx.MockTransport(down))
    await enroll(app, "emg-down-sender", "tok-s", CRASH)
    await enroll(app, "emg-down-rider", "tok-r", RIDER_1MI)

    resp = await send_alert(app, "emg-down-sender", "tok-s")
    body = resp.json()
    assert body["alerted_count"] == 0
    assert body["success"] is False
    assert "call 911" in body["message"]

    again = await send_alert(app, "emg-down-sender", "tok-s")
    assert again.status_code == 429


async def test_location_refresh_updates_timestamp(app, db):
    await enroll(app, "emg-refresh", "tok", CRASH, receive=False)
    await db.emergency_settings.update_one(
        {"emergency_device_id": "emg-refresh"},
        {"$set": {"location_updated_at": datetime.utcnow() - timedelta(hours=30)}},
    )
    async with client_for(app) as client:
        resp = await client.post(
            "/api/emergency/settings/emg-refresh",
            headers={"X-Device-Token": "tok"},
            json={"location": RIDER_1MI},
        )
    assert resp.status_code == 200
    doc = await db.emergency_settings.find_one({"emergency_device_id": "emg-refresh"})
    assert datetime.utcnow() - doc["location_updated_at"] < timedelta(minutes=1)
