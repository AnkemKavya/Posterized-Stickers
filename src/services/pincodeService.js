const INDIAN_PINCODE_REGEX = /^[1-9][0-9]{5}$/;

export function isValidIndianPincode(pincode) {
  return INDIAN_PINCODE_REGEX.test(String(pincode || '').trim());
}

/**
 * Fetches City/District and State directly from the India Post Pincode API.
 * Never caches or maintains any local/MongoDB pincode table.
 */
export async function lookupIndianPincode(rawPincode, { signal } = {}) {
  const pincode = String(rawPincode || '').trim();

  if (!isValidIndianPincode(pincode)) {
    const err = new Error('Please enter a valid 6-digit Indian pincode (cannot start with 0).');
    err.code = 'INVALID';
    throw err;
  }

  let response;
  try {
    response = await fetch(`https://api.postalpincode.in/pincode/${pincode}`, {
      method: 'GET',
      signal
    });
  } catch (networkErr) {
    if (networkErr?.name === 'AbortError') {
      throw networkErr;
    }
    const err = new Error('Unable to reach the pincode service right now. Please enter City and State manually.');
    err.code = 'UNAVAILABLE';
    throw err;
  }

  if (!response.ok) {
    const err = new Error('Pincode lookup service is temporarily unavailable. Please enter City and State manually.');
    err.code = 'UNAVAILABLE';
    throw err;
  }

  let payload;
  try {
    payload = await response.json();
  } catch {
    const err = new Error('Unexpected response from pincode service. Please enter City and State manually.');
    err.code = 'UNAVAILABLE';
    throw err;
  }

  const entry = Array.isArray(payload) ? payload[0] : null;
  const postOffice =
    entry?.Status === 'Success' && Array.isArray(entry.PostOffice) && entry.PostOffice.length > 0
      ? entry.PostOffice[0]
      : null;

  if (!postOffice) {
    const err = new Error(`Pincode ${pincode} was not found. Please check it or enter City and State manually.`);
    err.code = 'NOT_FOUND';
    throw err;
  }

  const city = String(postOffice.District || postOffice.Block || postOffice.Division || '').trim();
  const state = String(postOffice.State || '').trim();

  if (!city || !state) {
    const err = new Error(`Location details for pincode ${pincode} are unavailable. Please enter City and State manually.`);
    err.code = 'NOT_FOUND';
    throw err;
  }

  return {
    pincode,
    city,
    state,
    district: String(postOffice.District || '').trim(),
    postOfficeName: String(postOffice.Name || '').trim()
  };
}
