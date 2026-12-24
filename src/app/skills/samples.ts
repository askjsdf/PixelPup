import { readFile } from "node:fs/promises";
import sharp from "sharp";
import { compose, photoMaster, type Recipe } from "../../server/system/creativeRender";

// Render deliberately small public examples at page build time from an existing gallery sample.
// No visitor uploads, secrets, server API or image model are involved in this route.
export async function sampleSet(kind: Recipe, cover = false) {
  const master = await photoMaster(await readFile("public/gallery-art/otto-photo.webp"));
  const files = await compose([master], {
    kind,
    style: kind === "portrait" ? "club" : "pop",
    title: "Chief ball retriever",
    name: "Otto",
    pack: "fetch",
    lines: ["Heard it!", "On my way", "Again!", "Who, me?", "Out of juice", "Same time?"],
    traits: "",
    story: "",
  });
  const urls: Record<string, string> = {};
  const names = cover ? [kind === "portrait" ? "star-card" : "overview"] : Object.keys(files);
  for (const name of names) {
    const width =
      name === "overview"
        ? 680
        : name === "star-card"
          ? 360
          : name === "lockscreen"
            ? 230
            : name === "avatar"
              ? 250
              : 182;
    urls[name] =
      "data:image/webp;base64," +
      (await sharp(files[name]).resize(width).webp({ quality: 83 }).toBuffer()).toString("base64");
  }
  return urls;
}
