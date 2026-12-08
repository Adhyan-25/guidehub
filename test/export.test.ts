import { describe, expect, it } from "vitest";
import { guideToMarkdown, guideToPrintHtml } from "@/lib/export";
import { SAMPLES } from "@/lib/samples";

describe("guideToMarkdown", () => {
  it("writes the main guide sections with GitHub links", () => {
    const repo = SAMPLES[0];
    const md = guideToMarkdown(repo);
    expect(md.startsWith(`# ${repo.owner}/${repo.name}\n`)).toBe(true);
    expect(md).toContain("## Reading path");
    expect(md).toContain(`https://github.com/${repo.owner}/${repo.name}/blob/${repo.commitSha}/${repo.readingPath[0].path.split("/")[0]}`);
    if (repo.setup.length) expect(md).toContain(repo.setup[0].command);
  });

  it("builds a print page with contents and escaped text", () => {
    const repo = { ...SAMPLES[0], description: "<b>x</b> & y" };
    const html = guideToPrintHtml(repo);
    expect(html).toContain("&#60;b&#62;x&#60;/b&#62; &#38; y");
    expect(html).toContain('<nav class="toc">');
    expect(html).toContain('<section id="path">');
  });
});
