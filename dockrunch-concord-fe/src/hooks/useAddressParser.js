import { US_StateNames } from "@/utils/lib";
import { API } from "@/utils/API";

export default function useAddressParser() {

    const emptyAddress = { unit: '', address: '', city: '', state: '', zip: '', country: '' };

    const parseAddressString = (addressString) => {
        if (!addressString) return { ...emptyAddress };

        // Clean and normalize the input
        let cleaned = addressString
            .replace(/\s+/g, ' ') // Multiple spaces to single space
            .replace(/\s*,\s*/g, ', ') // Normalize comma spacing
            .replace(/,+/g, ',') // Multiple commas to single comma
            .replace(/^,|,$/, '') // Remove leading/trailing commas
            .trim();

        let unit = '', address = '', city = '', state = '', zip = '', country = 'USA';

        let sawZip = false;
        let sawState = false;

        // Step 1: Extract ZIP code (5 digits, sometimes with +4)
        const zipPattern = /\b(\d{5}(?:-\d{4})?)\b/;
        const zipMatch = cleaned.match(zipPattern);
        if (zipMatch) {
            sawZip = true;
            zip = zipMatch[1];
            cleaned = cleaned.replace(zipMatch[0], '').replace(/,\s*,/g, ',').trim();
        }

        // Step 2: Extract state (2-letter code, case insensitive)
        const statePattern = new RegExp(`\\b(${Object.keys(US_StateNames).join('|')})\\b`, 'i');
        const stateMatch = cleaned.match(statePattern);
        if (stateMatch) {
            sawState = true;
            state = stateMatch[1].toUpperCase();
            cleaned = cleaned.replace(stateMatch[0], '').replace(/,\s*,/g, ',').trim();
        }

        // Step 3: Extract country (common variations)
        const countryPattern = /\b(US|USA|United States|America|U\.S\.A\.?|U\.S\.?)\b/i;
        const countryMatch = cleaned.match(countryPattern);
        if (countryMatch) {
            country = 'USA';
            cleaned = cleaned.replace(countryMatch[0], '').replace(/,\s*,/g, ',').trim();
        }

        // Step 4: Split remaining parts by comma
        const parts = cleaned.split(',').map(part => part.trim()).filter(Boolean);

        if (parts.length === 0) return { unit, address, city, state, zip, country };

        // Step 5: Parse remaining parts
        const splitStreetAndCity = (value) => {
            const tokens = value.split(/\s+/).filter(Boolean);
            if (tokens.length < 2) {
                return { street: value, city: '' };
            }

            const addressTokens = new Set([
                'street', 'st', 'avenue', 'ave', 'road', 'rd', 'boulevard', 'blvd', 'drive',
                'dr', 'lane', 'ln', 'way', 'court', 'ct', 'place', 'pl', 'circle', 'cir',
                'trail', 'tr', 'parkway', 'pkwy', 'unit', 'apt', 'apartment', 'suite', 'ste',
                'room', 'rm', 'floor', 'fl'
            ]);
            const isCityToken = (token) => /^[a-zA-Z]+$/.test(token) && !addressTokens.has(token.toLowerCase());

            let cityTokens = [];
            const last = tokens[tokens.length - 1];
            const secondLast = tokens[tokens.length - 2];
            if (isCityToken(last) && isCityToken(secondLast)) {
                cityTokens = tokens.slice(-2);
            } else if (isCityToken(last)) {
                cityTokens = [last];
            }

            if (!cityTokens.length || tokens.length <= cityTokens.length) {
                return { street: value, city: '' };
            }

            const streetTokens = tokens.slice(0, tokens.length - cityTokens.length);
            return {
                street: streetTokens.join(' ').trim(),
                city: cityTokens.join(' ').trim()
            };
        };

        if (parts.length === 1) {
            // Only one part left - likely street address
            let streetPart = parts[0];
            if (sawState || sawZip) {
                const split = splitStreetAndCity(streetPart);
                if (split.city) {
                    streetPart = split.street;
                    city = split.city;
                }
            }
            const { unit: parsedUnit, address: parsedAddress } = parseStreetAddress(streetPart);
            unit = parsedUnit;
            address = parsedAddress;
        } else if (parts.length === 2) {
            // Two parts: street address and city
            const streetPart = parts[0];
            const { unit: parsedUnit, address: parsedAddress } = parseStreetAddress(streetPart);
            unit = parsedUnit;
            address = parsedAddress;
            city = parts[1];
        } else {
            // Three or more parts
            // Last part is likely city, first part is street address
            city = parts[parts.length - 1];
            const streetPart = parts[0];
            const { unit: parsedUnit, address: parsedAddress } = parseStreetAddress(streetPart);
            unit = parsedUnit;
            address = parsedAddress;

            // Middle parts could be additional address info or city continuation
            if (parts.length > 2) {
                const middleParts = parts.slice(1, -1);
                // If middle parts look like address continuation, add to address
                // Otherwise, might be city continuation
                for (const part of middleParts) {
                    if (isLikelyAddressContinuation(part)) {
                        address += `, ${part}`;
                    } else {
                        city = `${part}, ${city}`;
                    }
                }
            }
        }

        return { unit, address, city, state, zip, country };
    };

    // Helper function to parse street address and unit
    const parseStreetAddress = (streetPart) => {
        let unit = '', address = streetPart;

        // Common unit patterns found in documents
        const unitPatterns = [
            // Explicit unit indicators
            /^((?:apt|apartment|unit|suite|ste|room|rm|floor|fl|#)\s*[a-z0-9]+)\s+(.+)$/i,
            // Hash symbol units
            /^(#\s*[a-z0-9]+)\s+(.+)$/i
        ];

        for (const pattern of unitPatterns) {
            const match = streetPart.match(pattern);
            if (match) {
                const potentialUnit = match[1].trim();
                const remainingAddress = match[2].trim();

                // Validate unit - should be short and look like a unit
                if (potentialUnit.length <= 10 && isLikelyUnit(potentialUnit, remainingAddress)) {
                    unit = potentialUnit;
                    address = remainingAddress;
                    break;
                }
            }
        }

        if (!unit) {
            const inlineUnitPattern = /^(.*?)(?:\s+(apt|apartment|unit|suite|ste|room|rm|floor|fl|#)\s*([a-z0-9-]+))$/i;
            const inlineMatch = streetPart.match(inlineUnitPattern);
            if (inlineMatch) {
                unit = `${inlineMatch[2]} ${inlineMatch[3]}`.trim();
                address = inlineMatch[1].trim();
            }
        }

        return { unit, address };
    };

    // Helper to determine if something looks like a unit
    const isLikelyUnit = (potentialUnit, remainingAddress) => {
        // Explicit unit words
        if (/^(apt|apartment|unit|suite|ste|room|rm|floor|fl|#)/i.test(potentialUnit)) {
            return true;
        }

        // Short alphanumeric combinations
        if (/^[a-z]?\d+[a-z]?$/i.test(potentialUnit) && potentialUnit.length <= 4) {
            // Make sure remaining address has street indicators
            return /\b(st|street|ave|avenue|rd|road|blvd|boulevard|dr|drive|ln|lane|way|ct|court|pl|place)\b/i.test(remainingAddress);
        }

        return false;
    };

    // Helper to determine if a part is likely address continuation
    const isLikelyAddressContinuation = (part) => {
        // Contains common address keywords
        const addressKeywords = /\b(street|st|avenue|ave|road|rd|boulevard|blvd|drive|dr|lane|ln|way|court|ct|place|pl|circle|cir|trail|tr|parkway|pkwy|north|south|east|west|n|s|e|w)\b/i;

        // Contains building/complex names
        const buildingKeywords = /\b(building|bldg|complex|tower|plaza|center|centre)\b/i;

        return addressKeywords.test(part) || buildingKeywords.test(part);
    };

    const formatAddressForDisplay = (addressString) => {
        // console.log(addressString)
        if (!addressString || typeof addressString !== 'string') {
            return '';
        }

        // Create patterns for both state codes and full state names
        const stateCodes = Object.keys(US_StateNames).join('|');
        const stateNames = Object.values(US_StateNames).map(name => name.replace(/\s+/g, '\\s+')).join('|');
        const statePattern = new RegExp(`\\b(${stateCodes}|${stateNames})\\b`, 'i');

        const stateMatch = addressString.match(statePattern);

        if (stateMatch) {
            const stateIndex = stateMatch.index;
            const beforeState = addressString.substring(0, stateIndex).trim();
            const fromState = addressString.substring(stateIndex).trim();

            // Find the last word before state (likely city name)
            const beforeStateParts = beforeState.split(/\s+/);
            if (beforeStateParts.length > 1) {
                // Look for common address keywords to identify where street ends
                const addressKeywords = /\b(street|st|avenue|ave|road|rd|boulevard|blvd|drive|dr|lane|ln|way|court|ct|place|pl|circle|cir|trail|tr|parkway|pkwy)\b/i;

                let cityStartIndex = -1;

                // Find the last occurrence of address keywords
                const matches = [...beforeState.matchAll(new RegExp(addressKeywords, 'gi'))];
                if (matches.length > 0) {
                    const lastMatch = matches[matches.length - 1];
                    const lastKeywordEnd = lastMatch.index + lastMatch[0].length;

                    // City likely starts after the last address keyword
                    const afterKeyword = beforeState.substring(lastKeywordEnd).trim();
                    if (afterKeyword) {
                        cityStartIndex = lastKeywordEnd;
                    }
                }

                // Fallback: assume last 1-3 words before state are city
                if (cityStartIndex === -1) {
                    const potentialCityWords = Math.min(3, beforeStateParts.length - 1);
                    const cityWords = beforeStateParts.slice(-potentialCityWords);
                    const cityPhrase = cityWords.join(' ');
                    cityStartIndex = beforeState.lastIndexOf(cityPhrase);
                }

                if (cityStartIndex > 0) {
                    const streetPart = beforeState.substring(0, cityStartIndex).trim();
                    const cityStatePart = (beforeState.substring(cityStartIndex).trim() + ' ' + fromState).trim();

                    return `${streetPart}\n${cityStatePart}`;
                }
            }
        }

        // Fallback: if no state found or parsing fails, display as-is
        return addressString;
    };

    // Helper function to format address components into single-line display string (for value comparison)
    const formatAddress = (components) => {
        const addressParts = [];
        if (components.address || components.unit) addressParts.push([components.unit, components.address].filter(Boolean).join(' '));
        if (components.city) addressParts.push(components.city);
        if (components.state) addressParts.push(components.state);
        if (components.zip) addressParts.push(components.zip);
        if (components.country) addressParts.push(components.country);
        return addressParts.join(', ');
    };

    return {
        parseAddressString,
        parseAddressStringAsync: async (addressString) => {
            if (!addressString) return { ...emptyAddress };

            const fallback = parseAddressString(addressString);

            try {
                const response = await API.post('/parse-employer-address/', { address: addressString });
                const data = response?.data;
                if (!data || typeof data !== 'object') {
                    return fallback;
                }

                const parsed = {
                    unit: data.unit || '',
                    address: data.address || '',
                    city: data.city || '',
                    state: data.state || '',
                    zip: data.zip || '',
                    country: data.country || '',
                };

                const hasValues = Object.values(parsed).some(value => String(value || '').trim());
                if (!hasValues) {
                    return fallback;
                }

                return {
                    unit: parsed.unit || fallback.unit,
                    address: parsed.address || fallback.address,
                    city: parsed.city || fallback.city,
                    state: parsed.state || fallback.state,
                    zip: parsed.zip || fallback.zip,
                    country: parsed.country || fallback.country,
                };
            } catch (error) {
                console.error('Failed to parse address via LLM:', error);
                return fallback;
            }
        },
        formatAddressForDisplay,
        formatAddress
    };

}
