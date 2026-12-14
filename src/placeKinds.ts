// Hebrew names of the place kinds in places-index.json (pipeline/places.py).
// No imports, so Node scripts can load it too (scripts/claude-project.ts).
export const KIND_HE: Record<string, string> = {
  town: "עיר", village: "יישוב", locality: "מקום", peak: "פסגה", spring: "מעיין", cave: "מערה",
  water: "מים", landform: "תוואי שטח", waterfall: "מפל", stream: "נחל", viewpoint: "תצפית",
  camp: "חניון", attraction: "אתר", ruins: "עתיקות", reserve: "שמורה או גן", parking: "חניה",
  drinking_water: "מי שתייה", my_point: "נקודה שלי",
};
