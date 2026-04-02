import type { Tool } from "./types";

const FAKE_WEATHER: Record<string, { temp: number; condition: string }> = {
  tokyo: { temp: 18, condition: "Partly cloudy" },
  london: { temp: 12, condition: "Rainy" },
  "new york": { temp: 22, condition: "Sunny" },
  paris: { temp: 15, condition: "Overcast" },
  sydney: { temp: 28, condition: "Clear skies" },
};

export const weatherTool: Tool = {
  name: "get_weather",
  description: "Get the current weather for a city. This is a stub that returns fake data for demo purposes.",
  parameters: {
    type: "object",
    properties: {
      city: {
        type: "string",
        description: "The city name, e.g. 'Tokyo'",
      },
    },
    required: ["city"],
  },
  async execute(args) {
    const city = (args.city as string).toLowerCase();
    const weather = FAKE_WEATHER[city];

    if (!weather) {
      return `No weather data available for "${args.city}". Available cities: ${Object.keys(FAKE_WEATHER).join(", ")}`;
    }

    return `Weather in ${args.city}: ${weather.temp}°C, ${weather.condition}`;
  },
};
