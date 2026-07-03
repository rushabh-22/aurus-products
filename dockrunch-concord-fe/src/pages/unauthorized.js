import Layout from "@/components/layout/Layout";

const Unauthorized = () => {
    return (
        <Layout title={'Unauthorized'}>
            <p>
                You are not authorized to view this page. Please contact your administrator if you believe this is an error.
            </p>
        </Layout>
    )
}

export default Unauthorized