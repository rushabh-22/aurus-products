import { useAuth } from "@/context/AuthContext";
import Layout from "@/components/layout/Layout";

const DocumentVerification = () => {
    
    const { user } = useAuth();

    return (
        <Layout title={'Document Verification'}>
            <p></p>
        </Layout>
    )
}

export default DocumentVerification