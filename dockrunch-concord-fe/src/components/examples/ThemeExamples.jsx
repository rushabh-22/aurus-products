/**
 * EXAMPLE: Theme-Aware Component Implementation
 * 
 * This file demonstrates the recommended pattern for creating
 * theme-aware components in DoKrunch Frontend.
 * 
 * Copy this pattern to other components for consistent theme support.
 */

import { useTheme } from '@/context/ThemeContext';
import useThemeStyles from '@/hooks/useThemeStyles';
import styles from '@/styles/exampleComponent.module.css';

/**
 * Example 1: Simple component using CSS variables
 * (Most components should use this approach)
 */
export function SimpleThemeComponent() {
  return (
    <div className={styles.card}>
      {/* CSS variables in stylesheet handle all theme switching */}
      <h2>Theme-Aware Card</h2>
      <p>This component uses CSS variables for all styling.</p>
    </div>
  );
}

/**
 * Example 2: Component with theme detection
 * (Use when you need to conditionally render based on theme)
 */
export function ConditionalThemeComponent() {
  const { theme, isDark, isFinancial } = useTheme();

  return (
    <div className={styles.container}>
      {isDark && (
        <div className={styles.darkNotice}>
          💡 Dark mode is active
        </div>
      )}

      {isFinancial && (
        <div className={styles.financialNotice}>
          💚 Financial theme is active
        </div>
      )}

      {theme === 'light' && (
        <div className={styles.lightNotice}>
          ☀️ Light mode is active
        </div>
      )}
    </div>
  );
}

/**
 * Example 3: Component with dynamic styling
 * (Use when you need to apply different styles based on theme)
 */
export function DynamicThemeComponent() {
  const {
    theme,
    isDark,
    getTextColor,
    getBgColor,
    getBorderColor,
    getButtonColor,
  } = useThemeStyles();

  const cardStyle = {
    backgroundColor: getBgColor(),
    color: getTextColor(),
    borderColor: getBorderColor(),
    borderWidth: '1px',
    borderRadius: '8px',
    padding: '1rem',
  };

  const buttonStyle = {
    backgroundColor: getButtonColor(),
    color: '#ffffff',
    padding: '0.5rem 1rem',
    border: 'none',
    borderRadius: '4px',
    cursor: 'pointer',
  };

  return (
    <div style={cardStyle}>
      <h2>Dynamic Styling</h2>
      <p>Current theme: {theme}</p>
      <button style={buttonStyle}>
        Click me
      </button>
    </div>
  );
}

/**
 * Example 4: Theme Switcher Component
 * (Can be used to add theme switching to any page)
 */
export function ThemeSwitcher() {
  const { theme, switchTheme } = useTheme();

  const themes = [
    { name: 'light', label: 'Light', color: '#f3f3f3' },
    { name: 'dark', label: 'Dark', color: '#0f172a' },
    { name: 'financial', label: 'Financial', color: '#16a34a' },
  ];

  return (
    <div className={styles.themeSwitcher}>
      <p>Select Theme:</p>
      <div className={styles.buttonGroup}>
        {themes.map(({ name, label, color }) => (
          <button
            key={name}
            onClick={() => switchTheme(name)}
            className={theme === name ? styles.active : ''}
            style={{
              borderColor: color,
              backgroundColor: theme === name ? color : 'transparent',
            }}
          >
            {label}
          </button>
        ))}
      </div>
    </div>
  );
}

/**
 * Example 5: Complex component with multiple theme variants
 * (Use for components with many theme-specific styling needs)
 */
export function ComplexThemeComponent() {
  const { theme, isDark, isFinancial, isLight } = useTheme();

  // Define theme-specific classes or styles
  const getComponentClasses = () => {
    const baseClasses = styles.complexComponent;
    const themeClasses = {
      light: styles.lightVariant,
      dark: styles.darkVariant,
      financial: styles.financialVariant,
    };
    return `${baseClasses} ${themeClasses[theme]}`;
  };

  return (
    <div className={getComponentClasses()}>
      <div className={styles.header}>
        {/* Header content */}
      </div>

      <div className={styles.content}>
        {/* Use CSS variables for colors */}
        {isLight && <p className={styles.lightContent}>Light theme content</p>}
        {isDark && <p className={styles.darkContent}>Dark theme content</p>}
        {isFinancial && <p className={styles.financialContent}>Financial theme content</p>}
      </div>

      <div className={styles.footer}>
        {/* Footer content */}
      </div>
    </div>
  );
}

/**
 * Example 6: Form component with theme support
 * (Pattern for forms and inputs)
 */
export function ThemeAwareForm() {
  const { theme } = useTheme();

  return (
    <form className={styles.form}>
      <div className={styles.formGroup}>
        <label htmlFor="email" className={styles.label}>
          Email Address
        </label>
        <input
          id="email"
          type="email"
          className={styles.input}
          placeholder="Enter your email"
        />
      </div>

      <div className={styles.formGroup}>
        <label htmlFor="password" className={styles.label}>
          Password
        </label>
        <input
          id="password"
          type="password"
          className={styles.input}
          placeholder="Enter your password"
        />
      </div>

      <button type="submit" className={styles.submitButton}>
        Submit
      </button>
    </form>
  );
}

export default SimpleThemeComponent;
