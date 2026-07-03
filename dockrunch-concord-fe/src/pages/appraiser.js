import Layout from "@/components/layout/Layout";
import RoleHome from "@/components/roles/RoleHome";

const AppraiserPage = () => {
    return (
        <Layout title="Appraiser">
            <RoleHome
                roleLabel="Appraiser"
                tasks={[
                    "Review appraisal request details",
                    "Inspect property information",
                    "Submit valuation report"
                ]}
            />
        </Layout>
    );
};

export default AppraiserPage;
