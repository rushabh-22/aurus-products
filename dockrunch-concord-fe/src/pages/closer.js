import Layout from "@/components/layout/Layout";
import RoleHome from "@/components/roles/RoleHome";

const CloserPage = () => {
    return (
        <Layout title="Closer">
            <RoleHome
                roleLabel="Closer"
                tasks={[
                    "Prepare the closing package",
                    "Coordinate signing with all parties",
                    "Confirm funding and finalize closing"
                ]}
            />
        </Layout>
    );
};

export default CloserPage;
