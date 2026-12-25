// Explicit share links override the browser language without storing a preference.
const browserChinese = /^zh(?:-|$)/i.test(navigator.language || "");
const preferChinese = query => query.has("lang") ? query.get("lang") === "zh" : browserChinese;
const languageHash = zh => zh ? "#lang=zh" : browserChinese ? "#lang=en" : "";
