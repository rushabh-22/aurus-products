import { useAuth } from "@/context/AuthContext";

const RoleHome = ({ roleLabel, tasks = [] }) => {
    const { user } = useAuth();
    const fullName = [
        user?.first_name || '',
        user?.last_name || ''
    ].join(' ').trim() || user?.username || user?.email || 'there';

    return (
        <div style={{ padding: '24px' }}>
            <h1 style={{ fontSize: '24px', fontWeight: 600 }}>{roleLabel}</h1>
            <p style={{ marginTop: '8px' }}>Hi {fullName}</p>
            <div style={{ marginTop: '16px' }}>
                <h2 style={{ fontSize: '18px', fontWeight: 600 }}>My Tasks</h2>
                {tasks.length === 0 ? (
                    <p style={{ marginTop: '8px' }}>No tasks assigned yet.</p>
                ) : (
                    <ul style={{ marginTop: '8px', paddingLeft: '18px' }}>
                        {tasks.map((task) => (
                            <li key={task} style={{ marginBottom: '6px' }}>{task}</li>
                        ))}
                    </ul>
                )}
            </div>
        </div>
    );
};

export default RoleHome;
