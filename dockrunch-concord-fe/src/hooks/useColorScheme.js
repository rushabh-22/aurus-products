import { useEffect, useMemo, useState } from "react";
import { useMediaQuery } from "react-responsive";

// * useColorScheme is a hook that provides the current color scheme of the application and
//  * allows to update it. It first checks if the user has explicitly set the color scheme
//  * in the local storage. If not, it defaults to the system's preferred color scheme.
export const useColorScheme = () => {
    const systemPrefersDark = useMediaQuery({
        query: "(prefers-color-scheme: dark)",
    });

    const [isDark, setIsDark] = useState(() => {
        // Retrieve the color scheme from localStorage
        const savedScheme = localStorage.getItem("Theme");
        return savedScheme !== null ? JSON.parse(savedScheme) : undefined;
    });

    const value = useMemo(
        () => (isDark === undefined ? !!systemPrefersDark : isDark),
        [isDark, systemPrefersDark]
    );

    useEffect(() => {
        if (isDark !== undefined) {
            localStorage.setItem("Theme", JSON.stringify(isDark));
        }
    }, [isDark]);
    

    useEffect(() => {
        if (value) {
            document.body.classList.add("dark");
        } else {
            document.body.classList.remove("dark");
        }
    }, [value]);

    return {
        isDark: value,
        setIsDark,
    };
};
