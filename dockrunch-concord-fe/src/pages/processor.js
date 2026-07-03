import Layout from "@/components/layout/Layout";
import RoleHome from "@/components/roles/RoleHome";

const ProcessorPage = () => {
    return (
        <Layout title="Processor">
            <RoleHome
                roleLabel="Processor"
                tasks={[
                    "Collect missing borrower documents",
                    "Order appraisal and title reports",
                    "Prepare the loan file for review"
                ]}
            />
        </Layout>
    );
};

export default ProcessorPage;
