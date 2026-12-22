"""Opt-in greedy single-utterance CUDA decoder for this project's Qwen3-ASR."""

from types import SimpleNamespace
import torch
from transformers import StaticCache


class GraphDecoder:
    def __init__(self, model):
        self.t = model.thinker
        self.graph = None
        self.capacity = 4096

    def step(self):
        positions = (self.pos + self.delta).reshape(1, 1, 1).expand(3, 1, 1)
        mask = (self.indices <= self.pos).view(1, 1, 1, -1)
        hidden = self.t.model(
            input_ids=self.token,
            attention_mask=mask,
            position_ids=positions,
            past_key_values=self.cache,
            use_cache=True,
            cache_position=self.pos,
        )[0]
        return self.t.lm_head(hidden).argmax(-1)

    @torch.inference_mode()
    def __call__(self, input_ids, max_new_tokens, eos_token_id=(151645, 151643), **kwargs):
        length = input_ids.shape[1]
        if (
            input_ids.shape[0] != 1
            or length + max_new_tokens > self.capacity
            or not kwargs["attention_mask"].all()
        ):
            raise ValueError("Expected a single unpadded V2.2 segment")
        device = input_ids.device
        out = self.t(
            input_ids=input_ids,
            cache_position=torch.arange(length, device=device),
            use_cache=True,
            **kwargs
        )
        first = out.logits[:, -1:].argmax(-1)
        if self.graph is None:
            self.indices = torch.arange(self.capacity, device=device)
            self.pos = torch.tensor([length], device=device)
            self.token = first.clone()
            self.delta = self.t.rope_deltas.clone()
            self.cache = StaticCache(config=self.t.model.config, max_cache_len=self.capacity)
        self.delta.copy_(self.t.rope_deltas)
        self.pos.fill_(length)
        self.token.copy_(first)
        for i, layer in enumerate(out.past_key_values.layers):
            self.cache.update(
                layer.keys, layer.values, i, {"cache_position": self.indices[:length]}
            )
        del out
        if self.graph is None:
            stream = torch.cuda.Stream()
            stream.wait_stream(torch.cuda.current_stream())
            with torch.cuda.stream(stream):
                for _ in range(3):
                    self.step()
            torch.cuda.current_stream().wait_stream(stream)
            self.graph = torch.cuda.CUDAGraph()
            with torch.cuda.graph(self.graph):
                self.next_token = self.step()
        ids = [first.item()]
        while ids[-1] not in eos_token_id and len(ids) < max_new_tokens:
            self.graph.replay()
            ids.append(self.next_token.item())
            self.token.copy_(self.next_token)
            self.pos.add_(1)
        return SimpleNamespace(sequences=torch.cat([input_ids, input_ids.new_tensor([ids])], dim=1))
