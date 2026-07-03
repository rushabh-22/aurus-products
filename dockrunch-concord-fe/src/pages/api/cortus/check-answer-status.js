const CORTUS_API = process.env.NEXT_PUBLIC_CORTUS_API || 'http://localhost:5002';



export default async function handler(req, res) {
    try {
        if (req.method !== 'GET') {
            return res.status(405).json({ message: 'Method not allowed' });
        }

        const task_id = req.query.task_id;
        const response = await fetch(`${CORTUS_API}/chat/check-status/?task_id=${task_id}`, {
            method: 'GET',
            headers: {
                'Authorization': req.headers.authorization,
                'Content-Type': 'application/json'
            }
        });

        if (!response.ok) {
            throw new Error('Failed to check answer status');
        }

        const data = await response.json();
        console.log(data);
        res.status(200).json(data);
    } catch (error) {
        console.error(error);
        res.status(500).json({ message: 'Internal server error' });
    }
}