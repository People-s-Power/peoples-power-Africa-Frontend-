
import axios from 'axios';
import React, { useState } from 'react';
import { Modal } from "rsuite"
import { useRouter } from "next/router"
import { print } from "graphql"
import { ToastContainer, toast } from "react-toastify"
import "react-toastify/dist/ReactToastify.css"
import { SERVER_URL } from 'utils/constants';
import { CREATE_REVIEW } from 'apollo/queries/reviews';


const ratingLabels: Record<number, { label: string; color: string }> = {
    1: { label: 'Bad', color: 'text-red-500' },
    2: { label: 'Good', color: 'text-orange-500' },
    3: { label: 'Very Good', color: 'text-yellow-600' },
    4: { label: 'Excellent', color: 'text-green-500' },
    5: { label: 'Outstanding', color: 'text-emerald-600' },
}

const Reviews = ({ open, handelClick, userId }) => {
    const [reviews, setReviews] = useState([])
    const [rating, setRating] = useState(0)
    const [hoveredRating, setHoveredRating] = useState(0)
    const [body, setBody] = useState("")
    const [loading, setLoading] = useState(false)
    const { query } = useRouter()

    const activeRating = hoveredRating || rating

    const sendReview = async () => {
        setLoading(true)
        try {

            const { data } = await axios.post(SERVER_URL + "/graphql", {
                query: print(CREATE_REVIEW),
                variables: {
                    // input: {
                    body,
                    rating,
                    userId: userId,
                    author: query?.page
                    // }
                }
            })

            // console.log(data.message)
            toast("Review submitted successfully")
            setLoading(false)
            handelClick()
        } catch (e) {
            console.log(e)
            setLoading(false)
        }
    }

    return (
        <div>
            <Modal open={open} size="md" onClose={handelClick}>
                <Modal.Header>
                    {/* <div className="border-b border-gray-200 p-3 w-full flex justify-between"> */}
                    <Modal.Title>Rating and Reviews</Modal.Title>
                    {/* </div> */}
                </Modal.Header>
                <Modal.Body>
                    <div className='py-6'>
                        <div className='w-full space-y-5'>
                            {/* Star Rating */}
                            <div className="text-center">
                                <p className="text-sm text-gray-500 mb-3">How would you rate this person?</p>
                                <div className="flex justify-center items-center gap-1 cursor-pointer">
                                    {[1, 2, 3, 4, 5].map((star) => (
                                        <div
                                            key={star}
                                            onClick={() => setRating(star)}
                                            onMouseEnter={() => setHoveredRating(star)}
                                            onMouseLeave={() => setHoveredRating(0)}
                                            className="p-1 transition-transform hover:scale-125"
                                        >
                                            <svg
                                                xmlns="http://www.w3.org/2000/svg"
                                                width="32"
                                                height="32"
                                                fill={activeRating >= star ? "#C98821" : "#D9D9D9"}
                                                className="bi bi-star-fill transition-colors"
                                                viewBox="0 0 16 16"
                                            >
                                                <path d="M3.612 15.443c-.386.198-.824-.149-.746-.592l.83-4.73L.173 6.765c-.329-.314-.158-.888.283-.95l4.898-.696L7.538.792c.197-.39.73-.39.927 0l2.184 4.327 4.898.696c.441.062.612.636.282.95l-3.522 3.356.83 4.73c.078.443-.36.79-.746.592L8 13.187l-4.389 2.256z" />
                                            </svg>
                                        </div>
                                    ))}
                                </div>
                                {/* Rating Description Label */}
                                <div className="h-7 mt-2">
                                    {activeRating > 0 && (
                                        <span className={`text-sm font-semibold ${ratingLabels[activeRating].color}`}>
                                            {ratingLabels[activeRating].label}
                                        </span>
                                    )}
                                </div>
                            </div>

                            {/* Review Text */}
                            <div>
                                <label className="block text-sm font-medium text-gray-700 mb-1">Write your review</label>
                                <textarea
                                    value={body}
                                    onChange={e => setBody(e.target.value)}
                                    placeholder="Share your experience working with this person..."
                                    className='p-3 border border-gray-300 rounded-lg w-full h-28 resize-none focus:outline-none focus:ring-2 focus:ring-orange-200 focus:border-warning transition-all'
                                />
                            </div>

                            {/* Submit */}
                            <div className="flex justify-end">
                                <button
                                    onClick={() => sendReview()}
                                    disabled={loading || rating === 0}
                                    className={`px-6 py-2.5 text-center rounded-lg text-white font-medium transition-all ${rating === 0
                                            ? 'bg-gray-300 cursor-not-allowed'
                                            : 'bg-warning hover:opacity-90 shadow-sm hover:shadow-md'
                                        }`}
                                >
                                    {loading ? (
                                        <span className="flex items-center gap-2">
                                            <svg className="animate-spin h-4 w-4" viewBox="0 0 24 24">
                                                <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" fill="none" />
                                                <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" />
                                            </svg>
                                            Submitting...
                                        </span>
                                    ) : "Submit Review"}
                                </button>
                            </div>
                        </div>
                    </div>
                </Modal.Body>
            </Modal>
            <ToastContainer />

        </div>
    );
};

export default Reviews;