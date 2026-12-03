import fs from "node:fs";
import path from "node:path";
import YAML from "yaml";

export function loadConfig() {
  const configPath = path.resolve(process.cwd(), "config.yaml");
  return YAML.parse(fs.readFileSync(configPath, "utf8"));
}

