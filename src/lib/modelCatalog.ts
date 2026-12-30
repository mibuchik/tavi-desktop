import { MODEL_NAMES } from "./modelSelection";
import type { ModelCatalogItem } from "./types";

function hubSource(hfRepo: string, filename: string, ollamaTag?: string) {
  return {
    hfRepo,
    filename,
    downloadUrl: `https://huggingface.co/${hfRepo}/resolve/main/${filename}?download=true`,
    ollamaCmd: ollamaTag ? `ollama run hf.co/${hfRepo}:${ollamaTag}` : undefined,
  };
}

export const OFFICIAL_TAVI_MODELS: readonly ModelCatalogItem[] = [
  {
    id: "xallbi-nam",
    name: MODEL_NAMES["xallbi-nam"],
    family: "73B MoA · Qwen4-35B-A3B",
    quantLabel: "Aperfold Pack · 256 + 128 routed experts/block",
    ...hubSource("Aperfold/Thread-1-73B-GGUF", "thread-1-73b.gguf"),
    sizeBytes: 24_310_544_320,
    sha256: "b20dadfd4b0a3779f8f941bc82d885efbc1cc15fdb91de6e0277f4384fdf30da",
    previousReleases: [
      { sha256: "e921ba51c4ca353c9778d6ab25f79220a2e8b077b5a740dfb287ed0066032d1b", sizeBytes: 24_310_545_312 },
      { sha256: "06447b55e344fd45a97b9d12c4aa38cc50535285f5cd1f9fd76c2addec769bdb", sizeBytes: 24_310_545_312 },
    ],
    contextLabel: "1M max",
    speedLabel: "GPU + RAM · ClassLRU + UVA",
    minVramGb: 8,
    minRamGb: 32,
    llamaCmd: String.raw`XALL_CUDA_MANAGED_KV=1 XALL_NAM_MOD_STRIDE=0 ./llama-server -m ./thread-1-73b.gguf --port 11435 -c 1048576 -np 1 -ngl 99 -ot 'blk\.([0-3]?[0-9])\.ffn_.*_exps\..*=CPU' --load-mode mmap --moe-cache-mib 4096 --moe-cache-cpu-share 0.00 --fit off -fa on -ctk q4_0 -ctv q4_0 -t 12 -tb 16 -b 512 -ub 256 --dry-multiplier 0.65 --dry-base 1.75 --dry-allowed-length 4 --dry-penalty-last-n 512 --reasoning-format auto --spec-type draft-mtp --spec-draft-n-max 2 --spec-draft-p-min 0.45`,
  },
  {
    id: "xallbi-ion",
    name: MODEL_NAMES["xallbi-ion"],
    family: "MoE 35B-A3B · Full",
    quantLabel: "IQ4_XS (4.53 bpw, 0% 1–2 bit)",
    ...hubSource("Aperfold/Dabl-1-GGUF", "dabl-1-IQ4_XS.gguf", "IQ4_XS"),
    sizeBytes: 31_952_081_888,
    sha256: "b9ffa477afd9b6c02032283864c90d14f02ef2f219c852e440aa7311a6911c84",
    previousReleases: [
      { sha256: "06f85e104c4e78a45efae82e36c42917c2c3a7aa227cfbe37eef904de8852804", sizeBytes: 31_952_081_888 },
    ],
    contextLabel: "1M max",
    speedLabel: "GPU + RAM · --cpu-moe",
    minVramGb: 8,
    minRamGb: 32,
    llamaCmd: "llama-server --port 11435 -m dabl-1-IQ4_XS.gguf -c 1048576 -ngl 16 --cpu-moe --fit off -fa on -ctk q4_0 -ctv q4_0",
  },
  {
    id: "xallmi-lem",
    name: MODEL_NAMES["xallmi-lem"],
    family: "9B Dense · Full",
    quantLabel: "Q4_K_M (5.03 bpw, 0% 1–2 bit)",
    ...hubSource("Aperfold/Fimno-1-9B-GGUF", "fimno-1-Q4_K_M.gguf", "Q4_K_M"),
    sizeBytes: 5_638_155_840,
    sha256: "57c8c9b566bbb85aa5d4e1f621f1f45606693d6a95610dc9e91032b8288bdeb4",
    previousReleases: [
      { sha256: "118261125b84e1094ffa96ca3e2711bcdd1d5a1a4b5f9854a3a019cf5e903126", sizeBytes: 5_638_155_840 },
    ],
    contextLabel: "512K (YaRN 2×)",
    speedLabel: "GPU or GPU + RAM · --fit on",
    minVramGb: 8,
    minRamGb: 16,
    llamaCmd: "llama-server --port 11435 -m fimno-1-Q4_K_M.gguf -c 524288 --rope-scaling yarn --rope-scale 2 --yarn-orig-ctx 262144 --fit on --fit-ctx 524288 -fa on -ctk turbo3 -ctv turbo2",
  },
];
