# 🎨 DoKrunch Frontend - Theme System

## Overview

A comprehensive three-theme system (Light, Dark, Financial Green) for the DoKrunch Frontend application. Themes are managed globally using React Context, CSS variables, and localStorage persistence.

## 🚀 Quick Start

### Using Themes in Your Component

```jsx
// Method 1: CSS Variables (Recommended)
// In your *.module.css file:
.myComponent {
  background-color: var(--bg-main);
  color: var(--text-primary);
  border: 1px solid var(--border-color);
}

// Method 2: useTheme Hook
import { useTheme } from '@/context/ThemeContext';

function MyComponent() {
  const { theme, switchTheme } = useTheme();
  return <div>Current theme: {theme}</div>;
}

// Method 3: useThemeStyles Hook
import useThemeStyles from '@/hooks/useThemeStyles';

function MyComponent() {
  const { isDark, getTextColor } = useThemeStyles();
  return <div style={{ color: getTextColor() }}>Text</div>;
}
```

## 🎯 Available Themes

### Light Theme
- Primary: #2563eb (Blue)
- Background: #f8fafc (White)
- Best for: Daytime use, standard interface

### Dark Theme
- Primary: #3b82f6 (Bright Blue)
- Background: #0f172a (Very Dark)
- Best for: Night mode, reduced eye strain

### Financial Theme
- Primary: #16a34a (Professional Green)
- Background: #f5fff8 (Mint)
- Best for: Finance-focused sections

## 📁 File Structure

```
DoKrunch-Frontend/
├── src/
│   ├── context/
│   │   └── ThemeContext.js           ← Theme state management
│   ├── hooks/
│   │   └── useThemeStyles.js         ← Theme helper hook
│   ├── utils/
│   │   └── themeConfig.js            ← Theme configurations
│   ├── styles/
│   │   ├── globals.css               ← CSS variables (50+ per theme)
│   │   ├── 1003.module.css           ← Updated with theme support
│   │   └── exampleComponent.module.css
│   ├── components/
│   │   ├── layout/
│   │   │   ├── Header.js             ← Theme switcher UI
│   │   │   ├── Sidebar.js            ← Theme-aware
│   │   │   └── Layout.js             ← Theme-aware
│   │   └── examples/
│   │       └── ThemeExamples.jsx     ← 6 implementation patterns
│   └── pages/
│       └── _app.js                   ← ThemeProvider setup
├── tailwind.config.js                ← Tailwind theme colors
└── Documentation/
    ├── THEME_IMPLEMENTATION_GUIDE.md  ← Full guide (5000+ words)
    ├── THEME_QUICK_REFERENCE.md       ← Quick reference
    ├── THEME_1003_FORM_EXAMPLE.md     ← Form examples
    ├── THEME_IMPLEMENTATION_SUMMARY.md ← Implementation summary
    ├── THEME_TEAM_CHECKLIST.md        ← Team checklist
    └── README.md                      ← This file
```

## 🔧 How It Works

1. **User selects theme** via Header dropdown
2. **ThemeContext updates state** and saves to localStorage
3. **HTML root element updated**: `data-theme="dark"`
4. **CSS variables switch**: All colors update automatically
5. **Components re-render**: Using new colors

## 📝 CSS Variables

### Colors
```css
--primary           Main brand color
--text-primary      Main text color
--text-secondary    Secondary text
--bg-main           Main background
--bg-page           Page background
--border-color      Border color
```

**And 40+ more!** See `globals.css` for complete list.

### Usage
```css
.component {
  color: var(--text-primary);
  background: var(--bg-main);
  border: 1px solid var(--border-color);
}
```

## 🎓 Key Hooks

### useTheme
```jsx
const { theme, switchTheme } = useTheme();
// theme: 'light' | 'dark' | 'financial'
// switchTheme(name): Change theme
```

### useThemeStyles
```jsx
const {
  isDark,           // Boolean
  isFinancial,      // Boolean
  getTextColor(),   // Function
  getBgColor(),     // Function
  getBorderColor(), // Function
  getButtonColor()  // Function
} = useThemeStyles();
```

## 🌈 Color Palettes

### Light Theme Colors
```
Primary:     #2563eb
Background:  #f8fafc
Text:        #334155
Border:      #e2e8f0
```

### Dark Theme Colors
```
Primary:     #3b82f6
Background:  #0f172a
Text:        #f1f5f9
Border:      #334155
```

### Financial Theme Colors
```
Primary:        #16a34a
Background:     #f5fff8
Text:           #0d5a2e
Border:         #86efac
Green Palette:  #f0fdf4 to #145231 (9 shades)
```

## 📚 Documentation

| Document | Purpose |
|----------|---------|
| `THEME_IMPLEMENTATION_GUIDE.md` | Comprehensive guide with all patterns |
| `THEME_QUICK_REFERENCE.md` | Quick lookup for common tasks |
| `THEME_1003_FORM_EXAMPLE.md` | 1003 form specific examples |
| `THEME_IMPLEMENTATION_SUMMARY.md` | What was implemented |
| `THEME_TEAM_CHECKLIST.md` | Component update checklist |

## 🚦 Getting Started

### Step 1: Basic Component
```jsx
// src/components/MyComponent.js
import styles from '@/styles/myComponent.module.css';

export default function MyComponent() {
  return <div className={styles.card}>Content</div>;
}
```

### Step 2: Add CSS Variables
```css
/* src/styles/myComponent.module.css */
.card {
  background-color: var(--bg-main);      /* Changes with theme */
  color: var(--text-primary);            /* Changes with theme */
  border: 1px solid var(--border-color); /* Changes with theme */
  padding: 1rem;
  border-radius: 8px;
}
```

### Step 3: Done! ✨
- Component now supports all 3 themes
- localStorage persists preference
- Smooth transitions between themes

## ✅ Implementation Checklist

For each component:
- [ ] Use CSS variables for colors
- [ ] Test in Light theme
- [ ] Test in Dark theme
- [ ] Test in Financial theme
- [ ] Check text contrast (WCAG AA)
- [ ] No hardcoded colors remain

## 🎯 Best Practices

1. **Use CSS Variables First** (90% of styling)
   ```css
   /* Good ✅ */
   color: var(--text-primary);
   
   /* Bad ❌ */
   color: #334155;
   ```

2. **Use Tailwind Classes Second** (responsive design)
   ```jsx
   /* Good ✅ */
   <div className="bg-bg-main text-text-primary">
   
   /* Avoid */
   <div style={{ backgroundColor: '#f8fafc' }}>
   ```

3. **Use Hooks Last** (conditional logic only)
   ```jsx
   /* Good ✅ */
   const { isDark } = useTheme();
   if (isDark) { /* show dark-specific UI */ }
   
   /* Avoid */
   const { theme } = useTheme();
   return <div style={{ background: theme === 'dark' ? '#000' : '#fff' }}>
   ```

4. **Test All Themes** before committing
5. **Check Contrast** for readability
6. **No Inline Styles** when using variables
7. **Copy Patterns** from ThemeExamples.jsx

## 🔍 Troubleshooting

### Theme not persisting?
- Check localStorage is enabled
- Verify `ThemeProvider` wraps entire app in `_app.js`

### Colors not updating?
- Ensure using `var(--color-name)` not hardcoded colors
- Check CSS is being imported
- Clear browser cache

### Text not readable?
- Check contrast ratio: https://webaim.org/resources/contrastchecker/
- Compare with globals.css definitions
- Test all three themes

## 🤝 Contributing

When updating components:

1. Find hardcoded colors (search for `#`)
2. Replace with CSS variables from globals.css
3. Test all 3 themes visually
4. Verify accessibility
5. Update documentation if complex

## 📊 System Status

- ✅ Core system complete
- ✅ Three themes implemented
- ✅ Header theme switcher working
- ✅ localStorage persistence
- ✅ Full documentation provided
- ⏳ Components gradual migration

## 🎓 Learning Resources

- **New to themes?** → Read THEME_QUICK_REFERENCE.md
- **Deep dive?** → Read THEME_IMPLEMENTATION_GUIDE.md
- **See examples?** → Check src/components/examples/ThemeExamples.jsx
- **1003 form?** → Read THEME_1003_FORM_EXAMPLE.md
- **Team work?** → Use THEME_TEAM_CHECKLIST.md

## 🚀 Next Steps

1. Review THEME_QUICK_REFERENCE.md
2. Check ThemeExamples.jsx for patterns
3. Update your components:
   - Replace hardcoded colors with CSS variables
   - Test in all 3 themes
   - Commit with "refactor: add theme support to [component]"

## 📞 Support

### Common Questions

**Q: How do I add a new color to the theme?**
A: Add to all three theme blocks in globals.css, then use with `var(--color-name)`

**Q: Can I use Tailwind classes?**
A: Yes! Tailwind is configured with theme colors: `bg-bg-main`, `text-text-primary`, etc.

**Q: What if I need theme-specific logic?**
A: Use `useTheme()` hook to get current theme and conditionally render

**Q: How do I test a component in all themes?**
A: Use the theme switcher in the Header (top right icon)

**Q: Does old code break?**
A: No, non-themed components will still work, just won't change themes

## 📜 License & Ownership

- **Created**: November 20, 2025
- **Version**: 1.0
- **Maintained by**: DoKrunch Frontend Team
- **Last Updated**: November 20, 2025

## 🎉 Highlights

✨ **What's Included:**
- 3 complete color themes
- 50+ CSS variables
- 2 custom React hooks
- 6 implementation examples
- 5000+ words of documentation
- localStorage persistence
- Smooth CSS transitions
- Tailwind integration
- Full team checklist

---

**Ready to implement themes in your component? Start here:**
1. Open THEME_QUICK_REFERENCE.md
2. Find your component's CSS file
3. Replace colors with CSS variables
4. Test in all 3 themes
5. Done! ✨

**Questions?** Check the docs or see ThemeExamples.jsx
