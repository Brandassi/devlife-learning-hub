import { readFileSync, writeFileSync } from "node:fs";

const sourcePath = new URL("../src/generated/exercises.json", import.meta.url);
const targetPath = new URL("../src/generated/exerciseConceptIndex.json", import.meta.url);
const exercises = JSON.parse(readFileSync(sourcePath, "utf8"));

if (!Array.isArray(exercises)) {
  throw new Error("Expected src/generated/exercises.json to contain an array.");
}

const index = {};

for (const exercise of exercises) {
  if (
    typeof exercise?.id !== "string" ||
    exercise.id.trim() === "" ||
    typeof exercise?.conceptId !== "string" ||
    exercise.conceptId.trim() === "" ||
    Object.hasOwn(index, exercise.id)
  ) {
    throw new Error("Every exercise must have a unique ID and a concept ID.");
  }

  index[exercise.id] = exercise.conceptId;
}

writeFileSync(targetPath, `${JSON.stringify(index, null, 2)}\n`);
