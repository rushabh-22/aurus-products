import '@fortawesome/fontawesome-svg-core/styles.css';
import { config } from "@fortawesome/fontawesome-svg-core";
config.autoAddCss = false;

import '@/styles/globals.css';
import '@/styles/cortus.css';
import 'react-toastify/dist/ReactToastify.css';
import 'react-datepicker/dist/react-datepicker.css';

import { AuthProvider } from '@/context/AuthContext';
import { ThemeProvider, useTheme } from '@/context/ThemeContext';
import { ResultProvider } from '@/context/ResultsContext';
import { ToastContainer } from 'react-toastify';
import { MantineProvider } from '@mantine/core';
import '@mantine/core/styles.css';
import '@mantine/carousel/styles.css';

import { useEffect, useState } from 'react';
import dynamic from 'next/dynamic';

// Only render on client to avoid SSR issues with hooks
const AppContent = dynamic(() => Promise.resolve(AppContentComponent), { ssr: false });

// Mantine theme configuration wrapper - client only
const MantineTheme = dynamic(() => Promise.resolve(MantineThemeComponent), { ssr: false });

function AppContentComponent({ Component, pageProps }) {
  const { theme, switchTheme } = useTheme();
  
  return (
    <AuthProvider>
      <ResultProvider>
        <Component
          {...pageProps}
          toggleTheme={switchTheme}
          colorScheme={theme}
        />

        <ToastContainer
          position="top-center"
          autoClose={4000}
          hideProgressBar={false}
          newestOnTop={false}
          closeOnClick
          rtl={false}
          pauseOnFocusLoss
          draggable
          pauseOnHover
          theme={theme === "financial" ? "light" : theme}
        />
      </ResultProvider>
    </AuthProvider>
  );
}

function MantineThemeComponent({ children }) {
  const { theme } = useTheme();
  
  return (
    <MantineProvider
      withGlobalStyles
      withNormalizeCSS
      theme={{
        colorScheme: theme === "dark" ? "dark" : "light",
        primaryColor: theme === "financial" ? "financialGreen" : "blue",
        colors: {
          financialGreen: [
            "#e6f9ec",
            "#c8f0d6",
            "#a3e6bd",
            "#7edca3",
            "#5ad38a",
            "#38ca72",
            "#2dbd66",
            "#21a957",
            "#178647",
            "#106b38",
          ],
        },
        primaryShade: 5,
        defaultRadius: "md",
        components: {
          Button: {
            styles: (mantineTheme) => ({
              root:
                theme === "financial"
                  ? {
                      backgroundColor: mantineTheme.colors.financialGreen[5],
                      color: "white",
                      "&:hover": {
                        backgroundColor: mantineTheme.colors.financialGreen[6],
                      },
                    }
                  : {},
            }),
          },
          Paper: {
            styles: (mantineTheme) =>
              theme === "financial"
                ? {
                    root: {
                      backgroundColor: "#f5fff8",
                      borderColor: mantineTheme.colors.financialGreen[4],
                    },
                  }
                : {},
          },
          Card: {
            styles: (mantineTheme) =>
              theme === "financial"
                ? {
                    root: {
                      backgroundColor: "#f5fff8",
                      border: `1px solid ${mantineTheme.colors.financialGreen[4]}`,
                    },
                  }
                : {},
          },
        },
      }}
    >
      {children}
    </MantineProvider>
  );
}

function MyApp({ Component, pageProps }) {
  return (
    <ThemeProvider>
      <MantineTheme>
        <AppContent Component={Component} pageProps={pageProps} />
      </MantineTheme>
    </ThemeProvider>
  );
}

export default MyApp;
