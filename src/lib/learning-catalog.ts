import { learningCategories, learningResourceData } from "@/data/learning-resources";
import { parseLearningResources } from "./learning";

export { learningCategories };
export function getLearningResources() {
  return parseLearningResources(learningResourceData, learningCategories);
}
export function getLearningResource(id: string) {
  return getLearningResources().find(resource => resource.id === id);
}
