import Layout from "@/components/layout/Layout";
import RoleHome from "@/components/roles/RoleHome";

const ComplianceOfficerPage = () => {
    return (
        <Layout title="Compliance Officer">
            <RoleHome
                roleLabel="Compliance Officer"
                tasks={[
                    "Audit file for regulatory compliance",
                    "Verify required disclosures",
                    "Record compliance review notes"
                ]}
            />
        </Layout>
    );
};

export default ComplianceOfficerPage;
