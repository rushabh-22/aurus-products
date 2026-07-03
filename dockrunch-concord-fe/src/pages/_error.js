import React from 'react';
import Link from 'next/link';
import Head from 'next/head';
import { useRouter } from 'next/router';

function Error({ statusCode, err }) {
    const router = useRouter();

    // Customize messages based on status code
    const getErrorMessage = () => {
        switch (statusCode) {
            case 400:
                return 'Bad request';
            case 401:
                return 'You are not authorized to view this page';
            case 403:
                return 'Access to this resource is forbidden';
            case 404:
                return 'The page you were looking for could not be found';
            case 405:
                return 'Method not allowed';
            case 500:
                return 'Internal server error';
            case 502:
                return 'Bad gateway';
            case 503:
                return 'Service unavailable';
            default:
                return statusCode
                    ? `An error ${statusCode} occurred on the server`
                    : 'An error occurred on the client';
        }
    };

    return (
        <div className="min-h-screen flex flex-col items-center justify-center bg-gray-50 px-4">
            <Head>
                <title>Error {statusCode || 'Unknown'} | Your Website</title>
            </Head>

            <div className="max-w-md w-full bg-white shadow-lg rounded-lg p-8 text-center">
                <div className="mb-6">
                    <h1 className="text-6xl font-bold text-red-500 mb-2">
                        {statusCode || 'Error'}
                    </h1>
                    <p className="text-xl text-gray-700 mb-6">{getErrorMessage()}</p>

                    {process.env.NODE_ENV === 'development' && err && (
                        <div className="mt-4 p-4 bg-gray-100 rounded text-left overflow-auto max-h-64">
                            <p className="text-sm font-semibold mb-2">Error Details (visible in development only):</p>
                            <pre className="text-xs text-red-700 whitespace-pre-wrap">
                                {JSON.stringify(err, null, 2)}
                            </pre>
                        </div>
                    )}
                </div>

                <div className="space-y-4">
                    <button
                        onClick={() => router.back()}
                        className="w-full py-2 px-4 border border-gray-300 rounded shadow-sm text-gray-700 bg-white hover:bg-gray-50 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-gray-500"
                    >
                        Go Back
                    </button>

                    <Link href="/" className="block w-full py-2 px-4 border border-transparent rounded shadow-sm text-white bg-blue-600 hover:bg-blue-700 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-blue-500">
                        Return Home
                    </Link>
                </div>
            </div>

            <p className="mt-8 text-sm text-gray-500">
                If this problem persists, please contact support.
            </p>
        </div>
    );
}

Error.getInitialProps = ({ res, err }) => {
    const statusCode = res ? res.statusCode : err ? err.statusCode : 404;
    return { statusCode, err };
};

export default Error;