import asyncio
import time

from parrot_caption.events import EventBroker


class SlowSocket:
    def __init__(self, delay: float):
        self.delay = delay
        self.messages = []

    async def accept(self):
        pass

    async def send_json(self, body):
        await asyncio.sleep(self.delay)
        self.messages.append(body)


async def test_websocket_broadcasts_do_not_block_each_other():
    broker = EventBroker()
    first = SlowSocket(0.08)
    second = SlowSocket(0.08)
    broker._clients.update({first, second})

    started = time.perf_counter()
    await broker.publish("system.metrics", {"ok": True})
    elapsed = time.perf_counter() - started

    assert elapsed < 0.14
    assert len(first.messages) == 1
    assert len(second.messages) == 1

async def test_reconnect_replays_captions_but_not_old_recording_status():
    broker = EventBroker()
    await broker.publish("system.metrics", {"recording_status": {"backup_bytes": 4800}})
    await broker.publish("segment.created", {"id": "clip"})
    socket = SlowSocket(0)
    await broker.connect(socket)
    assert [message["event"] for message in socket.messages] == ["segment.created"]
