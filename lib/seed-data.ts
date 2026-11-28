import data from "../data/seed.json";
import type { TripState } from "./trip-types";
import{normalizeSharedDays}from'./shared-itinerary';
export const seed = normalizeSharedDays(structuredClone(data) as TripState);
