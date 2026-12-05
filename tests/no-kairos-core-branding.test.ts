import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const ROOT = process.cwd();

function collectFiles(dir: string, extensions: string[]): string[] {
  if (!fs.existsSync(dir)) return [];
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  const result: string[] = [];
  for (const entry of entries) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      result.push(...collectFiles(full, extensions));
    } else if (extensions.some((ext) => entry.name.endsWith(ext))) {
      result.push(full);
    }
  }
  return result;
}

describe("Identidade oficial e blindagem de marca", () => {
  it("nunca exibe a expressão 'KAIROS CORE' no frontend do cliente", () => {
    const appFiles = collectFiles(path.join(ROOT, "src", "app"), [".ts", ".tsx"]);
    const componentFiles = collectFiles(path.join(ROOT, "src", "components"), [".ts", ".tsx"]);
    const allUiFiles = [...appFiles, ...componentFiles];

    expect(allUiFiles.length).toBeGreaterThan(0);

    for (const filePath of allUiFiles) {
      const content = fs.readFileSync(filePath, "utf8");
      expect(content.toLowerCase()).not.toContain("kairos core");
    }
  });

  it("contém todas as 8 versões oficiais do mascote em WebP e o ícone apple-touch em PNG", () => {
    const mascotDir = path.join(ROOT, "public", "mascot");
    const variants = [
      "kairos-principal",
      "kairos-avatar",
      "kairos-boas-vindas",
      "kairos-explicando",
      "kairos-pensando",
      "kairos-comemorando",
      "kairos-configurando",
      "kairos-landing",
    ];

    for (const name of variants) {
      expect(fs.existsSync(path.join(mascotDir, `${name}.webp`))).toBe(true);
    }

    // apple-touch-icon precisa ser PNG (Safari não garante suporte a WebP) e 180x180.
    expect(fs.existsSync(path.join(mascotDir, "kairos-avatar-180.png"))).toBe(true);
  });

  it("não mantém PNGs pesados do mascote no repositório", () => {
    const mascotDir = path.join(ROOT, "public", "mascot");
    const LIMITE_BYTES = 200 * 1024;

    for (const entry of fs.readdirSync(mascotDir, { withFileTypes: true })) {
      if (!entry.isFile() || !entry.name.toLowerCase().endsWith(".png")) continue;
      const size = fs.statSync(path.join(mascotDir, entry.name)).size;
      expect(
        size,
        `${entry.name} tem ${size} bytes — acima do limite de ${LIMITE_BYTES} bytes`,
      ).toBeLessThanOrEqual(LIMITE_BYTES);
    }
  });
});
