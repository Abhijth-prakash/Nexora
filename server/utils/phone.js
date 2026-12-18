const phoneMessage = "Enter a valid local number or an international number with its +country code.";

function normalizePhone(value, country = "") {
  if (typeof value !== "string" || !/^\+?[\d ()-]+$/.test(value.trim())) return null;
  const number = value.trim().replace(/[ ()-]/g, "");
  if (/^(?:India|IN)?$/i.test(country.trim())) {
    if (/^[6-9]\d{9}$/.test(number)) return "+91" + number;
    if (/^91[6-9]\d{9}$/.test(number)) return "+" + number;
  }
  if (/^(?:Canada|CA|United States(?: of America)?|USA|US)$/i.test(country.trim()) &&
      /^[2-9]\d{2}[2-9]\d{6}$/.test(number)) return "+1" + number;
  if (number.startsWith("+1") && !/^\+1[2-9]\d{2}[2-9]\d{6}$/.test(number)) return null;
  if (number.startsWith("+91")) return /^\+91[6-9]\d{9}$/.test(number) ? number : null;
  return /^\+[1-9]\d{7,14}$/.test(number) ? number : null;
}

module.exports = { normalizePhone, phoneMessage };
