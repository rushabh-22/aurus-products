const createFontClass = (className = 'font-sans') => ({ className });

// Keep the existing consumer API without requiring build-time font downloads.
export const inter = createFontClass();
export const geist = createFontClass();
export const manrope = createFontClass();
