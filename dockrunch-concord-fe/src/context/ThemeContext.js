import { createContext, useState, useEffect, useContext } from 'react';

const ThemeContext = createContext();

export const useTheme = () => {
  const context = useContext(ThemeContext);
  if (!context) {
    throw new Error('useTheme must be used within ThemeProvider');
  }
  return context;
};

export function ThemeProvider({ children }) {
  const [theme, setTheme] = useState('light');

  // Load theme from localStorage on mount
  useEffect(() => {
    const savedTheme = localStorage.getItem('app-theme') || 'light';
    setTheme(savedTheme);
    applyTheme(savedTheme);
  }, []);

  const applyTheme = (themeName) => {
    const root = document.documentElement;
    
    // Remove all theme classes
    root.classList.remove('light-theme', 'dark-theme', 'financial-theme');
    
    // Add the new theme class
    root.classList.add(`${themeName}-theme`);
    
    // Set data attribute for CSS
    root.setAttribute('data-theme', themeName);
  };

  const switchTheme = (themeName) => {
    if (['light', 'dark', 'financial'].includes(themeName)) {
      setTheme(themeName);
      applyTheme(themeName);
      localStorage.setItem('app-theme', themeName);
    }
  };

  return (
    <ThemeContext.Provider value={{ theme, switchTheme }}>
      {children}
    </ThemeContext.Provider>
  );
}
