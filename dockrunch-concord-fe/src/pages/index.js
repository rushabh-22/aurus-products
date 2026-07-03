import { useRef, useEffect, useMemo, useState } from "react";
import styles from '@/styles/home.module.css';
import Image from 'next/image';
import clientLogo from '@/assets/home/client-logo-new.jpg';
import clientPic from '@/assets/home/client-testimonial-1.jpg';
import clientPic2 from '@/assets/home/client-testimonial-2.jpg';
import clientPic3 from '@/assets/home/client-testimonial-3.jpg';
import { inter } from '@/utils/fonts';
import AuthForm from '@/components/home/AuthForm';
import { useRouter } from 'next/router';
import { useAuth } from '@/context/AuthContext';
import { facts, features } from '@/utils/lib';
import Autoplay from "embla-carousel-autoplay";
import { Carousel } from "@mantine/carousel";
import Navbar from "@/components/home/NavBar";
import {
  faRobot,
  faShieldAlt,
  faCheckCircle,
  faCloud,
  faFilePdf,
  faDatabase,
  faTasks,
  faChartBar,
  faPlug,
  faHeadset,
  faChartLine,
  faDollarSign,
  faClock,
  faUsers,
} from "@fortawesome/free-solid-svg-icons";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";


export async function getServerSideProps() {
    const factNum = Math.floor(Math.random() * facts.length);
    return { props: { factNum } }
}

export const testimonials = [
  {
    text: "aurus.ai for mortgage companies is going to be the next evolutionary step forward in the Loan Process",
    author: "Christopher M",
    role: "Mortgage Broker",
    image: clientPic,
  },
  {
    text: "DoKrunch from Aurus is a blueprint for operational efficiency",
    author: "Praveen K",
    role: "CIO, Telecom Industry",
    image: clientPic2,
  },
  {
    text: "DoKrunch from Aurus.ai is going to be a game changer",
    author: "Joe N",
    role: "Sr. Corporate Counsel, Biotechnology Industry",
    image: clientPic3,
  },
];

export default function Home({ factNum }) {


    const router = useRouter();
    const { user, defaultMenu, loading } = useAuth();
const autoplay = useRef(
  Autoplay({ delay: 4000, stopOnInteraction: false })
);
    const [isRedirecting, setIsRedirecting] = useState(false);
    const [activeSlide, setActiveSlide] = useState(0);
    const [isAgentOnboardingOpen, setIsAgentOnboardingOpen] = useState(false);
    const inviteType = Array.isArray(router.query.invite_type)
        ? router.query.invite_type[0]
        : router.query.invite_type;
    const inviteRef = Array.isArray(router.query.ref)
        ? router.query.ref[0]
        : router.query.ref;
    const hasPublicInviteRef = Boolean(inviteRef);

    const redirectPath = useMemo(() => {
        if (hasPublicInviteRef) return null;
        if (!user?.activeRole) return null;
        if (user?.subscription_context?.billing_status === 'pending_verification') {
            return null;
        }
        if (user.activeRole === 'loan_officer' && !user?.loan_officer_profile) {
            return '/agent-onboarding';
        }
        return defaultMenu[user.activeRole] || '/role-select';
    }, [defaultMenu, hasPublicInviteRef, user]);

    useEffect(() => {
        if (!router.isReady) return;

        if (inviteType === 'workspace_member' && inviteRef) {
            router.replace(`/invites/accept?ref=${encodeURIComponent(inviteRef)}&invite_type=workspace_member`);
        }
    }, [inviteRef, inviteType, router, router.isReady]);

    useEffect(() => {
        if (loading) return;
        if (isAgentOnboardingOpen) return;
        if (!redirectPath) return;
        setIsRedirecting(true);
        router.replace(redirectPath);
    }, [isAgentOnboardingOpen, loading, redirectPath, router]);

    const showAuthSkeleton = loading || isRedirecting || (Boolean(user?.activeRole) && !isAgentOnboardingOpen && !hasPublicInviteRef);



 const slidesData = [
  {
    title: "Transform Your Document Processing",
    subtitle:
      "Eliminate manual data entry and reduce processing time by 85% with AI-powered automation.",
    stats: [
      { value: "98%", label: "Accuracy rate" },
      { value: "5 min", label: "Average processing time" },
    ],
    testimonial: testimonials[0],
 
    features: [
      {
        icon: faRobot,
        title: "AI Document Intelligence",
        description:
          "Automatically extract data from any loan document with machine learning.",
      },
      {
        icon: faShieldAlt,
        title: "Compliance Checks",
        description:
          "Built-in validation against lending regulations and requirements.",
      },
      {
        icon: faCheckCircle,
        title: "Smart Verification",
        description:
          "Cross-reference data points across multiple documents instantly.",
      },
      {
        icon: faCloud,
        title: "Cloud-Based Platform",
        description:
          "Access from anywhere with enterprise-grade security.",
      },
    ],
  },

  {
    title: "Powerful Features, Seamless Integration",
    subtitle:
      "Everything you need to streamline loan processing, all in one platform.",
    testimonial: testimonials[1],
   
    features: [
      {
        icon: faFilePdf,
        title: "PDF Processing",
        description:
          "Handle any PDF document format with intelligent text extraction.",
      },
      {
        icon: faDatabase,
        title: "Data Extraction",
        description:
          "Pull structured data from unstructured documents automatically.",
      },
      {
        icon: faTasks,
        title: "Workflow Automation",
        description:
          "Custom workflows tailored to your lending process.",
      },
      {
        icon: faChartBar,
        title: "Analytics Dashboard",
        description:
          "Real-time insights into processing metrics and performance.",
      },
      {
        icon: faPlug,
        title: "API Integration",
        description:
          "Connect seamlessly with your existing LOS and systems.",
      },
      {
        icon: faHeadset,
        title: "24/7 Support",
        description:
          "Dedicated support team available whenever you need help.",
      },
    ],
  },

  {
    title: "Measurable Impact on Your Bottom Line",
    subtitle:
      "Real results from our enterprise customers across the financial services industry.",
    stats: [
      { value: "85%", label: "Faster loan origination" },
      { value: "$9K", label: "Cost savings per loan" },
    ],
    testimonial: testimonials[2],
 
    
    features: [
      {
        icon: faChartLine,
        title: "Increased Throughput",
        description:
          "Process 3x more applications with the same team size.",
      },
      {
        icon: faDollarSign,
        title: "Reduced Costs",
        description:
          "Cut processing costs by up to 70% while improving accuracy.",
      },
      {
        icon: faClock,
        title: "Faster Decisions",
        description:
          "Reduce time-to-decision from days to hours.",
      },
      {
        icon: faUsers,
        title: "Better Experience",
        description:
          "Delight customers with faster approvals and seamless digital experiences.",
      },
    ],
  },
];



    const AuthSkeleton = () => (
        <section className={styles['login-section']}>
            <div className={styles['login-form']}>
                <div className={styles.authSkeleton}>
                    <div className={[styles.skeletonBlock, styles.skeletonTitle].join(' ')} />
                    <div className={[styles.skeletonBlock, styles.skeletonText].join(' ')} />
                    <div className={[styles.skeletonBlock, styles.skeletonInput].join(' ')} />
                    <div className={[styles.skeletonBlock, styles.skeletonInput].join(' ')} />
                    <div className={[styles.skeletonBlock, styles.skeletonButton].join(' ')} />
                    <div className={[styles.skeletonBlock, styles.skeletonDivider].join(' ')} />
                    <div className={[styles.skeletonBlock, styles.skeletonInput].join(' ')} />
                </div>
            </div>
        </section>
    );

    return (
        <div className={`${styles.home} w-screen overflow-hidden`}>
            <header className="  bg-navy-gradient">
                <div className=" px-8 py-4">
                    <Navbar/>
                </div>
                <div
                    // className={[styles["industry-fact"], inter.className].join(' ')}
                    // style={{ backgroundColor: facts[factNum].bgColor, borderLeftColor: facts[factNum].borderColor }}
                    className="bg-[linear-gradient(90deg,#0a2540_0%,#0f3460_100%),linear-gradient(90deg,rgba(255,192,0,0.08)_0%,rgba(255,192,0,0)_60%)] px-8 py-4 border-b-4 border-[#FFC000]"
                >
                    <div className=" text-lg text-white"><span className={styles["fact-title"]}>Did you know?</span>{facts[factNum].text}</div>
                    <div className={styles["fact-source"]}>Source: {facts[factNum].source}</div>
                </div>
            </header>
            <div  className="bg-[#e9eef5] px-4 py-6 md:px-8">
                

               <div className="mx-auto flex w-full max-w-[1800px] flex-col overflow-hidden rounded-[22px] border border-[#d7dfeb] bg-[#f7f9fc] shadow-xl lg:flex-row">
  <section className="w-full relative border-b border-[#d7dfeb] p-6 md:p-9 lg:w-[66%] lg:border-b-0 lg:border-r">
        
        {/* Slides */}
        {/* <div className="relative h-full bg-slate-700  ">
        
         
        </div> */}

        {/* Dots */}
         {/* <div className="flex justify-end items-end absolute bottom-7 left-[45%] h-full gap-3 ">
          {slidesData.map((_, i) => (
            <button
              key={i}
              onClick={() => setActive(i)}
              className={`h-3 rounded-full transition-all ${
                active === i
                  ? "bg-yellow-400 w-8"
                  : "bg-gray-300 w-3"
              }`}
            />
          ))}
        </div> */}

         <div className=" relative">
          <Carousel
            slideSize="100%"
            loop
            align="start"
            withControls={false}
            plugins={[autoplay.current]}
            onSlideChange={setActiveSlide}
          >
           {slidesData.map((slide, index) => (
            <Carousel.Slide key={index}>
            <div
              className={`flex flex-col space-y-5 transition-opacity duration-700 ease-in-out ${
                activeSlide === index ? "opacity-100" : "opacity-0"
              }`}
            >
              {/* Header */}
              <div className="">
                <h2 className="text-2xl font-bold text-[#061C39] mb-2">
                  {slide.title}
                </h2>
                <p className="text-gray-600 text-md">
                  {slide.subtitle}
                </p>
              </div>

              {/* Stats */}
              {slide.stats && (
                <div className="grid grid-cols-2 gap-4 ">
                  {slide.stats.map((stat, i) => (
                    <div
                      key={i}
                      className="bg-gradient-to-br from-[#061C39] to-[#0a2540] py-7 rounded-xl text-center"
                    >
                      <div className="text-yellow-400 text-2xl font-bold">
                        {stat.value}
                      </div>
                      <div className="text-white text-sm">
                        {stat.label}
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {/* Testimonial */}
              {slide.testimonial && (
                <div className="mt-6  rounded-lg border-l-4 border-bg-newS">
                  <div className="p-6 h-full bg-bg-newP rounded-lg backdrop-blur-sm flex flex-col justify-between gap-6">
                    <p className="text-white text-base italic mb-0">
                      "{slide.testimonial.text}"
                    </p>

                    <div className="flex items-center">
                      <div className="w-11 h-11 flex-shrink-0 mr-3 overflow-hidden rounded-full">
                        <Image
                          src={slide.testimonial.image}
                          alt={slide.testimonial.author}
                          width={45}
                          height={45}
                          className="w-11 h-11 rounded-full object-contain border-2 border-bg-newS"
                        />
                      </div>

                      <div>
                        <h4 className="text-bg-newS font-semibold text-sm">{slide.testimonial.author}</h4>
                        <div className="text-white/80 text-xs">{slide.testimonial.role}</div>
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {/* Features */}
              {slide.features && (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {slide.features.map((feature, i) => (
                    <div
                      key={i}
                      className="bg-gray-50 p-4 rounded-xl border border-gray-200 flex gap-3 hover:shadow-lg hover:-translate-y-1 transition"
                    >
                      <div className="w-9 h-9 rounded-lg p-3 flex items-center justify-center bg-gradient-to-br from-[#061C39] to-[#0a2540] text-yellow-400">
<FontAwesomeIcon icon={feature.icon} />                      
</div>

                      <div>
                        <h3 className="text-sm font-bold text-[#061C39] mb-1">
                          {feature.title}
                        </h3>
                        <p className="text-xs text-gray-600">
                          {feature.description}
                        </p>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
            </Carousel.Slide>
          ))}
          </Carousel>
         </div>
                  </section>
               <div className=" w-[35%]">
                 {showAuthSkeleton ? <AuthSkeleton /> : <AuthForm onAgentOnboardingToggle={setIsAgentOnboardingOpen} />}
               </div>
               </div>
            </div>
        </div>
    );
}











        //     const industryFacts = [
        //     {
        //         icon: "📊",
        //         title: "Industry Insight:",
        //         fact: "Loan officers spend an average of 23 hours per week on document review and verification. DoKrunch reduces this to just 3 hours through intelligent automation, allowing you to focus on what matters most - your clients.",
        //         source: "Mortgage Bankers Association",
        //         publication: "2024 Technology Survey",
        //         date: "March 2024"
        //     },
        //     {
        //         icon: "💡",
        //         title: "McKinsey Research:",
        //         fact: "Financial institutions that implement AI-driven document processing see a 60-70% reduction in operational costs and improve processing speeds by up to 80%, with error rates dropping below 2%.",
        //         source: "McKinsey & Company",
        //         publication: "AI in Financial Services: Transforming the Industry",
        //         date: "January 2024"
        //     },
        //     {
        //         icon: "🏦",
        //         title: "Fannie Mae Report:",
        //         fact: "Automated underwriting systems process loan applications 75% faster than manual methods, while maintaining higher accuracy rates. Digital mortgage platforms are projected to handle 80% of all loan originations by 2025.",
        //         source: "Fannie Mae",
        //         publication: "Digital Transformation in Mortgage Lending Report",
        //         date: "December 2023"
        //     },
        //     {
        //         icon: "📈",
        //         title: "Deloitte Analysis:",
        //         fact: "Banks leveraging AI for document processing achieve ROI within 6-9 months, with average cost savings of $9,200 per loan and customer satisfaction scores improving by 40%.",
        //         source: "Deloitte",
        //         publication: "Future of Financial Services: AI & Automation",
        //         date: "February 2024"
        //     },
        //     {
        //         icon: "🚀",
        //         title: "Supply Chain Insight:",
        //         fact: "End-to-end supply chain digitization can reduce processing times by 90% and cut documentation errors by 85%. Organizations with automated document workflows report 3x faster throughput.",
        //         source: "Gartner Supply Chain Research",
        //         publication: "Digital Supply Chain Transformation Study",
        //         date: "November 2023"
        //     },
        //     {
        //         icon: "💼",
        //         title: "BCG Study:",
        //         fact: "Financial services firms that adopted intelligent automation for document processing reduced manual data entry by 95% and improved compliance accuracy by 50%, while freeing up staff to focus on high-value customer interactions.",
        //         source: "Boston Consulting Group",
        //         publication: "Banking Technology Innovation Report",
        //         date: "October 2023"
        //     },
        //     {
        //         icon: "🔍",
        //         title: "Accenture Research:",
        //         fact: "AI-powered document intelligence reduces loan processing time from an average of 45 days to just 6 days, with 98% accuracy in data extraction across multiple document formats.",
        //         source: "Accenture",
        //         publication: "Intelligent Automation in Banking",
        //         date: "January 2024"
        //     },
        //     {
        //         icon: "📦",
        //         title: "Logistics Insight:",
        //         fact: "Supply chain companies using AI document processing reduce shipment delays by 65% and cut documentation processing costs by $12,000 per month on average, while improving invoice accuracy to 99.2%.",
        //         source: "Supply Chain Management Review",
        //         publication: "2024 Technology Impact Study",
        //         date: "February 2024"
        //     },
        //     {
        //         icon: "🌐",
        //         title: "Freddie Mac Data:",
        //         fact: "Automated loan document verification systems detect fraud 3x more effectively than manual review, while processing applications 80% faster and reducing compliance violations by 70%.",
        //         source: "Freddie Mac",
        //         publication: "Automated Underwriting Systems Performance Report",
        //         date: "December 2023"
        //     },
        //     {
        //         icon: "⚡",
        //         title: "PwC Analysis:",
        //         fact: "Organizations implementing intelligent document processing achieve 40% reduction in operational costs, 50% improvement in processing speed, and 90% decrease in human error rates within the first year.",
        //         source: "PricewaterhouseCoopers",
        //         publication: "AI & Automation ROI Study - Financial Services",
        //         date: "March 2024"
        //     }
        // ];
