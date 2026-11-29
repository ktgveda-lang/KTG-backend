'use strict';

module.exports = (res, error, statusCode = 500) => {
    const isDevelopment = process.env.NODE_ENV === 'development';

    const errorResponse = {
        status: false,
        message: error.message || 'An error occurred'
    };

    if (isDevelopment) {
        errorResponse.name = error.name;
        errorResponse.stack = error.stack;
    }

    console.error('Error:', {
        name: error.name,
        message: error.message,
        stack: error.stack,
        timestamp: new Date().toISOString()
    });

    return res.status(statusCode).send(errorResponse);
};
