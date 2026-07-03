import { useTheme } from '@/context/ThemeContext';

/**
 * Custom hook for theme-aware styling
 * Usage:
 * const { theme, isDark, isFinancial, getColor } = useThemeStyles();
 */
export const useThemeStyles = () => {
  const { theme } = useTheme();

  const isDark = theme === 'dark';
  const isFinancial = theme === 'financial';
  const isLight = theme === 'light';

  // Get color based on current theme
  const getColor = (lightColor, darkColor, financialColor) => {
    switch (theme) {
      case 'dark':
        return darkColor;
      case 'financial':
        return financialColor || lightColor;
      default:
        return lightColor;
    }
  };

  // Get background color based on theme
  const getBgColor = () => {
    switch (theme) {
      case 'dark':
        return '#0f172a';
      case 'financial':
        return '#f5fff8';
      default:
        return '#ffffff';
    }
  };

  // Get text color based on theme
  const getTextColor = () => {
    switch (theme) {
      case 'dark':
        return '#f1f5f9';
      case 'financial':
        return '#0d5a2e';
      default:
        return '#334155';
    }
  };

  // Get border color based on theme
  const getBorderColor = () => {
    switch (theme) {
      case 'dark':
        return '#334155';
      case 'financial':
        return '#86efac';
      default:
        return '#e2e8f0';
    }
  };

  // Get button colors
  const getButtonColor = () => {
    switch (theme) {
      case 'dark':
        return '#3b82f6';
      case 'financial':
        return '#16a34a';
      default:
        return '#2563eb';
    }
  };

  return {
    theme,
    isDark,
    isFinancial,
    isLight,
    getColor,
    getBgColor,
    getTextColor,
    getBorderColor,
    getButtonColor,
  };
};

export default useThemeStyles;
