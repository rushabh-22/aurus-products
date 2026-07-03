import Layout from "@/components/layout/Layout";
import RoleHome from "@/components/roles/RoleHome";

const LoanAssistantPage = () => {
    return (
        <Layout title="Loan Assistant">
            <RoleHome
                roleLabel="Loan Assistant"
                tasks={[
                    "Schedule borrower follow-ups",
                    "Track checklist items and due dates",
                    "Update pipeline notes"
                ]}
            />
        </Layout>
    );
};

export default LoanAssistantPage;
