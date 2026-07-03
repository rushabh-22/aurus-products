const CORTUS_API = process.env.NEXT_PUBLIC_CORTUS_API || 'http://localhost:5002';

export default async function handler(req, res) {
    try {
        if (req.method !== 'POST') {
            return res.status(405).json({ message: 'Method not allowed' });
        }

        // console.log(req.headers.authorization);

        const payload = req.body;
        const response = await fetch(`${CORTUS_API}/documents/process-external/`, {
            method: 'POST',
            headers: {
                'Authorization': req.headers.authorization,
                'Content-Type': 'application/json'
            },
            body: JSON.stringify(payload)
        });

        // Check if the response was successful
        if (!response.ok) {
            // Forward the error from the external API
            const errorData = await response.text();
            return res.status(response.status).json({ message: 'Error from external API', error: errorData });
        }

        const data = await response.json();
        
        return res.status(response.status).json(data);


    } catch (error) {
        console.error(error);
        res.status(500).json({ message: 'Internal server error' });
    }


}
