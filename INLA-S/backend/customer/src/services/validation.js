const { PROVINCE_SET } = require("../lib/vietnamProvinces");

const CUSTOMER_TYPES = ["business", "individual"];
const TAX_ID_RE = /^\d{10}$|^\d{13}$/;
const CUSTOMER_PHONE_RE = /^[0-9]{1,16}$/;
// Control characters except \t, \n, \r (multi-line textarea fields).
const MULTILINE_CONTROL_RE = /[\u0000-\u0008\u000B\u000C\u000E-\u001F]/;

const CUSTOMER_READ_ONLY_FIELDS = ["id", "code", "createdAt", "createdBy", "updatedAt", "updatedBy"];

function cleanText(value, maxLen) {
  if (value === undefined || value === null) return undefined;
  const text = String(value).trim();
  if (!text || text.length > maxLen || /[\u0000-\u001F]/.test(text)) return null;
  return text;
}

function cleanProvince(value) {
  const text = cleanText(value, 256);
  return text && PROVINCE_SET.has(text) ? text : null;
}

function cleanOptionalText(value, maxLen) {
  if (value === undefined || value === null || value === "") return null;
  const text = String(value).trim();
  if (!text || text.length > maxLen || /[\u0000-\u001F]/.test(text)) return null;
  return text;
}

function cleanNullablePreserveWhitespace(value, maxLen, controlRe = /[\u0000-\u001F]/) {
  if (value === undefined) return undefined;
  if (value === null || value === "") return null;
  const text = String(value);
  if (text.length > maxLen || controlRe.test(text)) return null;
  return text;
}

function cleanWebsiteUrl(value, maxLen = 256) {
  if (value === undefined) return undefined;
  if (value === null || value === "") return null;
  const text = String(value).trim();
  let ok = Boolean(text) && text.length <= maxLen && !/[\u0000-\u001F\u007F\s]/.test(text);
  if (ok) {
    try {
      const url = new URL(text);
      ok = (url.protocol === "http:" || url.protocol === "https:") && Boolean(url.hostname);
    } catch {
      ok = false;
    }
  }
  if (!ok) throw invalid("website", "Website phải là URL http/https hợp lệ.");
  return text;
}

function cleanCustomerPhone(value) {
  if (value === undefined) return undefined;
  if (value === null || value === "") return null;
  const text = String(value);
  if (!CUSTOMER_PHONE_RE.test(text)) return null;
  return text;
}

function cleanEmailFormat(value) {
  const email = String(value).trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254) return null;
  return email;
}

function cleanCustomerEmail(value) {
  if (value === undefined) return undefined;
  if (value === null || value === "") return null;
  if (typeof value !== "string") return null;
  return cleanEmailFormat(value);
}

function cleanTaxId(value) {
  const text = value === undefined || value === null ? "" : String(value).trim();
  if (!TAX_ID_RE.test(text)) return null;
  return text;
}

function cleanEnum(value, allowed) {
  if (value === undefined) return undefined;
  return allowed.includes(value) ? value : null;
}

function cleanBool(value) {
  if (value === undefined) return undefined;
  if (typeof value === "boolean") return value;
  return null;
}

function invalid(field, message) {
  const error = new Error(message || `Invalid ${field}.`);
  error.name = "ValidationError";
  return error;
}

function rejectCustomerReadOnlyFields(body) {
  for (const key of CUSTOMER_READ_ONLY_FIELDS) {
    if (body[key] !== undefined) throw invalid(key, `Field ${key} is read-only.`);
  }
}

function cleanListStatus(value) {
  if (value === undefined || value === null || value === "") return null;
  if (value === "0" || value === 0) return 0;
  if (value === "1" || value === 1) return 1;
  return null;
}

function cleanListProvince(value) {
  if (value === undefined || value === null) return null;
  const text = String(value).trim();
  if (!text || text.length > 256) return null;
  return text;
}

function cleanListHasPrimaryContact(value) {
  if (value === true) return true;
  if (String(value).toLowerCase() === "true") return true;
  return null;
}

function parseCreateCustomer(body) {
  rejectCustomerReadOnlyFields(body);
  const customerType = cleanEnum(body.customerType, CUSTOMER_TYPES);
  const name = cleanText(body.name, 256);
  const shortName = cleanNullablePreserveWhitespace(body.shortName, 256);
  const taxId = cleanTaxId(body.taxId);
  const phone = cleanCustomerPhone(body.phone);
  const email = cleanCustomerEmail(body.email);
  const addressLine = cleanNullablePreserveWhitespace(body.addressLine, 4000, MULTILINE_CONTROL_RE);
  const province = cleanProvince(body.province);
  const website = cleanWebsiteUrl(body.website, 256);
  const notes = cleanNullablePreserveWhitespace(body.notes, 4000, MULTILINE_CONTROL_RE);

  if (!customerType) throw invalid("customerType");
  if (!name) throw invalid("name", "Nhập tên khách hàng.");
  if (!taxId) throw invalid("taxId", "Mã số thuế gồm 10 hoặc 13 chữ số.");
  if (body.phone !== undefined && body.phone !== null && body.phone !== "" && phone === null) {
    throw invalid("phone", "Phone must be 1–16 digits.");
  }
  if (body.shortName !== undefined && body.shortName !== null && body.shortName !== "" && shortName === null) {
    throw invalid("shortName");
  }
  if (body.email !== undefined && body.email !== null && body.email !== "" && email === null) {
    throw invalid("email", "Email không hợp lệ.");
  }
  if (
    body.addressLine !== undefined &&
    body.addressLine !== null &&
    body.addressLine !== "" &&
    addressLine === null
  ) {
    throw invalid("addressLine");
  }
  if (!province) throw invalid("province", "Tỉnh/thành phố không hợp lệ.");
  if (body.website !== undefined && body.website !== null && body.website !== "" && website === null) {
    throw invalid("website");
  }
  if (body.notes !== undefined && body.notes !== null && body.notes !== "" && notes === null) {
    throw invalid("notes");
  }

  let contacts = [];
  if (body.contacts !== undefined) {
    if (!Array.isArray(body.contacts)) throw invalid("contacts");
    contacts = body.contacts.map((item) => parseCreateContact(item));
    validateAtMostOnePrimary(contacts);
  }

  return {
    customerType,
    name,
    shortName: shortName ?? null,
    taxId,
    phone: phone ?? null,
    email: email ?? null,
    addressLine: addressLine ?? null,
    province,
    website: website ?? null,
    notes: notes ?? null,
    contacts,
  };
}

function parseUpdateCustomer(body) {
  rejectCustomerReadOnlyFields(body);
  const customerType = cleanEnum(body.customerType, CUSTOMER_TYPES);
  const name = body.name !== undefined ? cleanText(body.name, 256) : undefined;
  const shortName =
    body.shortName === null ? null : body.shortName !== undefined ? cleanNullablePreserveWhitespace(body.shortName, 256) : undefined;
  const taxId = body.taxId !== undefined ? cleanTaxId(body.taxId) : undefined;
  const phone = body.phone !== undefined ? cleanCustomerPhone(body.phone) : undefined;
  const email =
    body.email !== undefined ? cleanCustomerEmail(body.email) : undefined;
  const addressLine =
    body.addressLine === null
      ? null
      : body.addressLine !== undefined
        ? cleanNullablePreserveWhitespace(body.addressLine, 4000, MULTILINE_CONTROL_RE)
        : undefined;
  const province = body.province !== undefined ? cleanProvince(body.province) : undefined;
  const website =
    body.website === null ? null : body.website !== undefined ? cleanWebsiteUrl(body.website, 256) : undefined;
  const notes =
    body.notes === null ? null : body.notes !== undefined ? cleanNullablePreserveWhitespace(body.notes, 4000, MULTILINE_CONTROL_RE) : undefined;

  if (body.customerType !== undefined && !customerType) throw invalid("customerType");
  if (body.name !== undefined && !name) throw invalid("name", "Nhập tên khách hàng.");
  if (body.taxId !== undefined && !taxId) throw invalid("taxId", "Mã số thuế gồm 10 hoặc 13 chữ số.");
  if (body.phone !== undefined && body.phone !== null && body.phone !== "" && phone === null) {
    throw invalid("phone", "Phone must be 1–16 digits.");
  }
  if (body.province !== undefined && !province) throw invalid("province", "Tỉnh/thành phố không hợp lệ.");
  if (body.shortName !== undefined && body.shortName !== null && body.shortName !== "" && shortName === null) {
    throw invalid("shortName");
  }
  if (body.email !== undefined && body.email !== null && body.email !== "" && email === null) {
    throw invalid("email", "Email không hợp lệ.");
  }
  if (
    body.addressLine !== undefined &&
    body.addressLine !== null &&
    body.addressLine !== "" &&
    addressLine === null
  ) {
    throw invalid("addressLine");
  }
  if (body.website !== undefined && body.website !== null && body.website !== "" && website === null) {
    throw invalid("website");
  }
  if (body.notes !== undefined && body.notes !== null && body.notes !== "" && notes === null) {
    throw invalid("notes");
  }

  const update = {};
  if (customerType) update.customerType = customerType;
  if (name) update.name = name;
  if (body.shortName !== undefined) update.shortName = shortName;
  if (taxId) update.taxId = taxId;
  if (body.phone !== undefined) update.phone = phone;
  if (body.email !== undefined) update.email = email;
  if (body.addressLine !== undefined) update.addressLine = addressLine;
  if (province) update.province = province;
  if (body.website !== undefined) update.website = website;
  if (body.notes !== undefined) update.notes = notes;
  if (Object.keys(update).length === 0) throw invalid("body");
  return update;
}

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const CONTACT_PHONE_RE = /^[0-9]{1,16}$/;
const CONTACT_READ_ONLY_FIELDS = ["id", "createdAt", "updatedAt", "createdBy", "snapshotBy"];

function rejectContactReadOnlyFields(body) {
  for (const key of CONTACT_READ_ONLY_FIELDS) {
    if (body[key] !== undefined) throw invalid(key, `Field ${key} is read-only.`);
  }
}

function cleanContactPhone(value) {
  if (value === undefined) return undefined;
  const text = String(value);
  if (!CONTACT_PHONE_RE.test(text)) return null;
  return text;
}

function cleanContactOptionalEmail(value) {
  if (value === undefined) return undefined;
  if (value === null || value === "") return null;
  return cleanEmailFormat(value);
}

function cleanContactOptionalText(value, maxLen) {
  if (value === undefined) return undefined;
  if (value === null || value === "") return null;
  const text = String(value);
  if (text.length > maxLen || /[\u0000-\u001F]/.test(text)) return null;
  return text;
}

function cleanContactNotes(value) {
  if (value === undefined) return undefined;
  if (value === null || value === "") return null;
  const text = String(value);
  if (MULTILINE_CONTROL_RE.test(text)) return null;
  return text;
}

function parseContactId(value) {
  const id = cleanUuid(value);
  if (!id) throw invalid("contactId");
  return id;
}

function cleanUuid(value) {
  if (value === undefined) return undefined;
  const text = String(value).trim();
  if (!UUID_RE.test(text)) return null;
  return text.toLowerCase();
}

function validateAtMostOnePrimary(contacts) {
  const primaries = contacts.filter((c) => c.isPrimary);
  if (primaries.length > 1) {
    throw invalid("contacts", "At most one contact may be primary.");
  }
}

function parseCreateContact(body) {
  rejectContactReadOnlyFields(body);
  const fullName = cleanText(body.fullName, 256);
  const jobTitle = cleanContactOptionalText(body.jobTitle, 256);
  const department = cleanContactOptionalText(body.department, 256);
  const email = cleanContactOptionalEmail(body.email);
  const phone = cleanContactPhone(body.phone);
  const notes = cleanContactNotes(body.notes);
  const isPrimary = cleanBool(body.isPrimary);
  if (!fullName) throw invalid("fullName");
  if (body.jobTitle !== undefined && body.jobTitle !== null && body.jobTitle !== "" && jobTitle === null) {
    throw invalid("jobTitle");
  }
  if (
    body.department !== undefined &&
    body.department !== null &&
    body.department !== "" &&
    department === null
  ) {
    throw invalid("department");
  }
  if (body.email !== undefined && body.email !== null && body.email !== "" && email === null) {
    throw invalid("email", "Email không hợp lệ.");
  }
  if (!phone) throw invalid("phone", "Phone must be 1–16 digits.");
  if (body.notes !== undefined && body.notes !== null && body.notes !== "" && notes === null) {
    throw invalid("notes");
  }
  if (body.isPrimary !== undefined && isPrimary === null) throw invalid("isPrimary");
  return {
    fullName,
    jobTitle: jobTitle ?? null,
    department: department ?? null,
    email: email ?? null,
    phone,
    notes: notes ?? null,
    isPrimary: isPrimary === true,
  };
}

function parseUpdateContact(body) {
  rejectContactReadOnlyFields(body);
  const fullName = body.fullName !== undefined ? cleanText(body.fullName, 256) : undefined;
  const jobTitle =
    body.jobTitle === null ? null : body.jobTitle !== undefined ? cleanContactOptionalText(body.jobTitle, 256) : undefined;
  const department =
    body.department === null
      ? null
      : body.department !== undefined
        ? cleanContactOptionalText(body.department, 256)
        : undefined;
  const email = body.email !== undefined ? cleanContactOptionalEmail(body.email) : undefined;
  const phone = body.phone !== undefined ? cleanContactPhone(body.phone) : undefined;
  const notes =
    body.notes === null ? null : body.notes !== undefined ? cleanContactNotes(body.notes) : undefined;
  const isPrimary = cleanBool(body.isPrimary);
  const customerId = body.customerId !== undefined ? cleanUuid(body.customerId) : undefined;
  if (body.fullName !== undefined && !fullName) throw invalid("fullName");
  if (body.jobTitle !== undefined && body.jobTitle !== null && body.jobTitle !== "" && jobTitle === null) {
    throw invalid("jobTitle");
  }
  if (
    body.department !== undefined &&
    body.department !== null &&
    body.department !== "" &&
    department === null
  ) {
    throw invalid("department");
  }
  if (body.email !== undefined && body.email !== null && body.email !== "" && email === null) {
    throw invalid("email", "Email không hợp lệ.");
  }
  if (body.phone !== undefined && !phone) throw invalid("phone", "Phone must be 1–16 digits.");
  if (body.notes !== undefined && body.notes !== null && body.notes !== "" && notes === null) {
    throw invalid("notes");
  }
  if (body.isPrimary !== undefined && isPrimary === null) throw invalid("isPrimary");
  if (body.customerId !== undefined && !customerId) throw invalid("customerId");
  const update = {};
  if (fullName) update.fullName = fullName;
  if (body.jobTitle !== undefined) update.jobTitle = jobTitle;
  if (body.department !== undefined) update.department = department;
  if (body.email !== undefined) update.email = email;
  if (body.phone !== undefined) update.phone = phone;
  if (body.notes !== undefined) update.notes = notes;
  if (isPrimary !== undefined) update.isPrimary = isPrimary;
  if (customerId) update.customerId = customerId;
  if (Object.keys(update).length === 0) throw invalid("body");
  return update;
}

function parseAddSales(body) {
  const salesUsername =
    body.salesUsername === undefined || body.salesUsername === null
      ? null
      : cleanEmailFormat(body.salesUsername);
  if (!salesUsername) throw invalid("salesUsername", "salesUsername must be a valid email.");
  return { salesUsername: salesUsername.toLowerCase() };
}

const escapeLike = (s) => String(s).replace(/[\\%_]/g, "\\$&");

function phoneSearchPatterns(q) {
  const trimmed = String(q).trim();
  const patterns = [`%${escapeLike(trimmed)}%`];
  const compact = trimmed.replace(/[\s.\-+()]/g, "");
  if (/^\d+$/.test(compact)) patterns.push(`%${compact}%`);
  return [...new Set(patterns)];
}

function parseListFilters(query) {
  const customerType = query?.customerType ? cleanEnum(query.customerType, CUSTOMER_TYPES) : null;
  const status = query?.status !== undefined && query?.status !== null && String(query.status) !== ""
    ? cleanListStatus(query.status)
    : null;
  const province = query?.province ? cleanListProvince(query.province) : null;
  const q = query?.q ? String(query.q).trim().slice(0, 200) : null;
  const hasPrimaryContactRaw = query?.hasPrimaryContact;
  const hasPrimaryContactSent =
    hasPrimaryContactRaw !== undefined &&
    hasPrimaryContactRaw !== null &&
    String(hasPrimaryContactRaw).trim() !== "";
  const hasPrimaryContact = hasPrimaryContactSent ? cleanListHasPrimaryContact(hasPrimaryContactRaw) : null;
  if (query?.customerType && !customerType) throw invalid("customerType");
  if (
    query?.status !== undefined &&
    query?.status !== null &&
    String(query.status) !== "" &&
    status === null
  ) {
    throw invalid("status");
  }
  if (query?.province && !province) throw invalid("province");
  if (hasPrimaryContactSent && hasPrimaryContact !== true) throw invalid("hasPrimaryContact");
  return { customerType, status, province, q, hasPrimaryContact: hasPrimaryContact === true };
}

module.exports = {
  parseCreateCustomer,
  parseUpdateCustomer,
  parseCreateContact,
  parseUpdateContact,
  parseAddSales,
  parseContactId,
  parseListFilters,
  phoneSearchPatterns,
  escapeLike,
};