import asyncio
import uuid
from collections import deque
from datetime import datetime, timezone

from fastapi import WebSocket

from .schemas import WsEnvelope


class EventBroker:
    def __init__(self, history_size: int = 500) -> None:
        self._clients: set[WebSocket] = set()
        self._history: deque[WsEnvelope] = deque(maxlen=history_size)
        self._sequence = 0
        self._lock = asyncio.Lock()

    async def connect(self, websocket: WebSocket, after_sequence: int = 0) -> None:
        await websocket.accept()
        async with self._lock:
            self._clients.add(websocket)
            replay = [event for event in self._history if event.sequence > after_sequence]
        for event in replay:
            await websocket.send_json(event.model_dump(mode="json"))

    def disconnect(self, websocket: WebSocket) -> None:
        self._clients.discard(websocket)

    async def publish(
        self, event: str, payload: dict, session_id: str | None = None
    ) -> WsEnvelope:
        async with self._lock:
            self._sequence += 1
            envelope = WsEnvelope(
                event=event,
                event_id=str(uuid.uuid4()),
                session_id=session_id,
                occurred_at=datetime.now(timezone.utc),
                sequence=self._sequence,
                payload=payload,
            )
            # A replayed recording status could make a disconnected recorder look healthy.
            if event != "system.metrics":
                self._history.append(envelope)
            clients = list(self._clients)
        body = envelope.model_dump(mode="json")

        async def send(client: WebSocket) -> WebSocket | None:
            try:
                await asyncio.wait_for(client.send_json(body), timeout=2.0)
                return None
            except Exception:
                return client

        dead = [
            client
            for client in await asyncio.gather(*(send(client) for client in clients))
            if client is not None
        ]
        for client in dead:
            self.disconnect(client)
        return envelope


broker = EventBroker()
