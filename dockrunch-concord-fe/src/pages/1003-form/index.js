// import { useState } from "react";
import Layout from "@/components/layout/Layout";
import { inter } from "@/utils/fonts";
import styles from '@/styles/1003.module.css';
import { FormProvider, ProcessingProvider } from "@/context/1003FormContext";
import ApplicationProgress from "@/components/1003/ApplicationProgress";
import FormPageLayout from "@/components/1003/FormPageLayout";


const index = ({ toggleTheme, colorScheme }) => {

    return (
        <FormProvider>
            <ProcessingProvider>
                <Layout title={'1003 Mortgage Application'}  >
                    {/* <div className={['content', styles.container1003, inter.className].join(' ')}>
                        
                       
                      
                    </div> */}
                     <div className=" px-6 py-3">
                        <ApplicationProgress/>
                     </div>
                      <div className=" px-6">
                            <FormPageLayout />
                        </div>
                </Layout>
            </ProcessingProvider>
        </FormProvider>
    )
}

export default index
