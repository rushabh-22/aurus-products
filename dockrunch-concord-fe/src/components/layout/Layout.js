// import { useState, useRef } from "react";
// import Sidebar from "./Sidebar";
// import Header from "./Header";
// import withAuth from '@/components/shared/withAuth';
// import CortusChat from "@/components/cortus/chat";
// import { useAuth } from "@/context/AuthContext";
// import Head from 'next/head';
// // import cortusLogo from '@/assets/cortus/cortus-logo.png';
// import { MantineProvider } from '@mantine/core';
// import '@mantine/core/styles.css';
// import '@mantine/carousel/styles.css';



// const Layout = ({ children, title, backButton = false }) => {
//     const [isChatOpen, setIsChatOpen] = useState(false);
//     const { isChartsVisible, setIsChartsVisible } = useAuth();
//     const particlesRef = useRef(null);

//    const [colorScheme, setColorScheme] = useState("light");

//   const toggleTheme = () => {
//     const newTheme = colorScheme === "light" ? "dark" : "light";
//     setColorScheme(newTheme);

//     if (newTheme === "dark") {
//       document.documentElement.classList.add("dark");
//     } else {
//       document.documentElement.classList.remove("dark");
//     }
//   };
//     const toggleChat = () => {
//         setIsChatOpen(prevState => !prevState);
//     };

//     // Generate emotion particles on hover
//     // const generateParticles = () => {
//     //     if (!particlesRef.current) return;

//     //     const particlesContainer = particlesRef.current;

//     //     // Clear existing particles
//     //     particlesContainer.innerHTML = '';

//     //     // Generate new particles
//     //     for (let i = 0; i < 5; i++) {
//     //         const particle = document.createElement('div');
//     //         particle.className = 'emotion-particle';
//     //         particle.style.left = `${Math.random() * 80 + 10}%`;
//     //         particle.style.top = `${Math.random() * 80 + 10}%`;
//     //         particle.style.animationDelay = `${Math.random() * 0.5}s`;
//     //         particlesContainer.appendChild(particle);

//     //         // Remove particle after animation
//     //         setTimeout(() => {
//     //             if (particle.parentNode) {
//     //                 particle.parentNode.removeChild(particle);
//     //             }
//     //         }, 2000);
//     //     }
//     // };

//     return (
//         <MantineProvider withGlobalStyles withNormalizeCSS
//         theme={{
//         colorScheme,
//       }}>
//             <Head>
//                 <title>DoKrunch</title>
//             </Head>
//             <div className={` h-full flex flex-row ${colorScheme === "dark" ? "bg-gray-900 text-white" : "bg-gray-50 text-black"}`}>
//                 <Sidebar colorScheme={colorScheme} />
//                 <main>
//                     <Header title={title} backButton={backButton} toggleTheme={toggleTheme} colorScheme={colorScheme} isChatVisible={isChatOpen} onToggleChat={toggleChat} showChartsToggle={true} isChartsVisible={isChartsVisible} onToggleCharts={() => setIsChartsVisible(!isChartsVisible)} />
//                     {children}

//                     {/* Enhanced Cortus Avatar Button and Chat */}
//                     <div className="cortus-container">

//                         {/* Enhanced Cortus Chat Portal */}
//                         <CortusChat
//                             closeChat={() => setIsChatOpen(false)}
//                             isVisible={isChatOpen}
//                         />
//                     </div>

//                 </main>
//             </div>
//         </MantineProvider>
//     )
// }

// export default withAuth(Layout)
import { useState } from "react";
import Sidebar from "./Sidebar";
import Header from "./Header";
import withAuth from "@/components/shared/withAuth";
import CortusChat from "@/components/cortus/chat";
import { useAuth } from "@/context/AuthContext";
import { useTheme } from "@/context/ThemeContext";
import Head from "next/head";

const Layout = ({ children, title, backButton = false }) => {
  const { theme, switchTheme } = useTheme();
  const [isChatOpen, setIsChatOpen] = useState(false);
  const { isChartsVisible, setIsChartsVisible } = useAuth();

  return (
    < >
      <Head>
        <title>DoKrunch</title>
      </Head>

      <div
        className={`h-screen w-screen overflow-hidden flex flex-row ${
          theme === "dark"
            ? "bg-gray-900 text-white"
            : theme === "financial"
            ? "bg-[#f5fff8] text-black"
            : "bg-gray-50 text-black"
        }`}
      >
        <Sidebar colorScheme={theme} />

        <main>
          <Header
            title={title}
            backButton={backButton}
            toggleTheme={switchTheme}
            colorScheme={theme}
            isChatVisible={isChatOpen}
            onToggleChat={() => setIsChatOpen(!isChatOpen)}
            showChartsToggle
            isChartsVisible={isChartsVisible}
            onToggleCharts={() => setIsChartsVisible(!isChartsVisible)}
          />

          {children}

          <CortusChat
            closeChat={() => setIsChatOpen(false)}
            isVisible={isChatOpen}
          />
        </main>
      </div>
    </>
  );
};

export default withAuth(Layout);
