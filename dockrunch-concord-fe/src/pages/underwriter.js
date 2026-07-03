import Layout from "@/components/layout/Layout";
import RoleHome from "@/components/roles/RoleHome";

const UnderwriterPage = () => {
    return (
        <Layout title="Underwriter">
            <RoleHome
                roleLabel="Underwriter"
                tasks={[
                    "Review income and asset documents",
                    "Validate underwriting conditions",
                    "Update underwriting status notes"
                ]}
            />
        </Layout>
    );
};

export default UnderwriterPage;
