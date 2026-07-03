// Theme configuration with color palettes for all three themes
export const themeConfig = {
  light: {
    name: 'Light',
    colors: {
      primary: '#2563eb',
      primaryDark: '#1d4ed8',
      primaryLight: '#dbeafe',
      background: '#f8fafc',
      surface: '#ffffff',
      text: '#334155',
      textSecondary: '#64748b',
      border: '#e2e8f0',
      success: '#10b981',
      danger: '#ef4444',
      warning: '#f59e0b',
      info: '#3b82f6',
    }
  },
  dark: {
    name: 'Dark',
    colors: {
      primary: '#3b82f6',
      primaryDark: '#1e40af',
      primaryLight: '#1e3a8a',
      background: '#0f172a',
      surface: '#1e293b',
      text: '#f1f5f9',
      textSecondary: '#cbd5e1',
      border: '#334155',
      success: '#10b981',
      danger: '#ef4444',
      warning: '#f59e0b',
      info: '#3b82f6',
    }
  },
  financial: {
    name: 'Financial Green',
    colors: {
      primary: '#16a34a',
      primaryDark: '#15803d',
      primaryLight: '#dcfce7',
      background: '#f5fff8',
      surface: '#ffffff',
      text: '#0d5a2e',
      textSecondary: '#16a34a',
      border: '#86efac',
      success: '#10b981',
      danger: '#ef4444',
      warning: '#f59e0b',
      info: '#3b82f6',
      financialGreen: '#16a34a',
      financialGreenLight: '#dcfce7',
    }
  }
};

// Helper function to get theme by name
export const getTheme = (themeName) => {
  return themeConfig[themeName] || themeConfig.light;
};

// Helper function to apply theme to DOM
export const applyThemeToDOM = (themeName) => {
  const root = document.documentElement;
  root.classList.remove('light-theme', 'dark-theme', 'financial-theme');
  root.classList.add(`${themeName}-theme`);
  root.setAttribute('data-theme', themeName);
};

// Helper function to get current theme
export const getCurrentTheme = () => {
  return localStorage.getItem('app-theme') || 'light';
};

// Helper function to save theme preference
export const saveThemePreference = (themeName) => {
  localStorage.setItem('app-theme', themeName);
  applyThemeToDOM(themeName);
};
