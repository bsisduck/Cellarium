"""Expected runtime assets for the pinned, published 4-bit revision.

Sizes let startup detect incomplete snapshots without a network request.
Hugging Face verifies and atomically places each downloaded blob.
"""

MODEL_FILES = {'config.json': 3366,
 'controls_sample.json': 65185883,
 'decoders/dong/config.json': 68,
 'decoders/dong/mean_delta_global.json': 508433,
 'decoders/dong/model.safetensors': 12100,
 'decoders/emeraldbay/config.json': 68,
 'decoders/emeraldbay/mean_delta_global.json': 679423,
 'decoders/emeraldbay/model.safetensors': 12100,
 'decoders/hepg2/config.json': 68,
 'decoders/hepg2/mean_delta_global.json': 583532,
 'decoders/hepg2/model.safetensors': 12100,
 'decoders/jurkat/config.json': 68,
 'decoders/jurkat/mean_delta_global.json': 590640,
 'decoders/jurkat/model.safetensors': 12100,
 'decoders/k562/config.json': 68,
 'decoders/k562/mean_delta_global.json': 590062,
 'decoders/k562/model.safetensors': 12100,
 'decoders/l1000/config.json': 68,
 'decoders/l1000/mean_delta_global.json': 381662,
 'decoders/l1000/model.safetensors': 12100,
 'decoders/norman/config.json': 68,
 'decoders/norman/mean_delta_global.json': 574197,
 'decoders/norman/model.safetensors': 12100,
 'decoders/parse/config.json': 68,
 'decoders/parse/mean_delta_global.json': 623804,
 'decoders/parse/model.safetensors': 12100,
 'decoders/rpe1/config.json': 68,
 'decoders/rpe1/mean_delta_global.json': 586577,
 'decoders/rpe1/model.safetensors': 12100,
 'decoders/sciplex/config.json': 68,
 'decoders/sciplex/mean_delta_global.json': 639582,
 'decoders/sciplex/model.safetensors': 12100,
 'decoders/tahoe/config.json': 68,
 'decoders/tahoe/mean_delta_global.json': 680602,
 'decoders/tahoe/model.safetensors': 12100,
 'decoders/tisch/config.json': 68,
 'decoders/tisch/mean_delta_global.json': 633353,
 'decoders/tisch/model.safetensors': 12100,
 'decoders/vcc/config.json': 68,
 'decoders/vcc/mean_delta_global.json': 617673,
 'decoders/vcc/model.safetensors': 12100,
 'generation_config.json': 182,
 'kg_sentences.json': 30786275,
 'model.safetensors': 4349384022,
 'model.safetensors.index.json': 97889,
 'tokenizer.json': 36338171,
 'tokenizer_config.json': 1468}
DOWNLOAD_BYTES = sum(MODEL_FILES.values())

# Same tokenizer, controls and decoders, with four unquantized weight shards.
BF16_FILES = {name: size for name, size in MODEL_FILES.items() if name != "model.safetensors"}
BF16_FILES.update({
    "config.json": 3161,
    "model.safetensors.index.json": 58653,
    "model-00001-of-00004.safetensors": 5325376820,
    "model-00002-of-00004.safetensors": 4011422861,
    "model-00003-of-00004.safetensors": 6069289109,
    "model-00004-of-00004.safetensors": 55050998,
})
