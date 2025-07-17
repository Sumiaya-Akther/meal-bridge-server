const express = require('express');
const cors = require('cors');
require('dotenv').config();
const { MongoClient, ServerApiVersion, ObjectId } = require('mongodb');
const admin = require("firebase-admin");
const stripe = require('stripe')(process.env.PAYMENT_GATWAY_KEY);
const app = express();
const port = process.env.PORT || 5000;

// Middleware
app.use(cors());
app.use(express.json());

const decodedKey = Buffer.from(process.env.FB_SERVICE_KEY, 'base64').toString('utf8');
const serviceAccount = JSON.parse(decodedKey);


//var serviceAccount = require("./firebase-serviceAccountKey.json");

admin.initializeApp({
    credential: admin.credential.cert(serviceAccount)
});


const uri = `mongodb+srv://${process.env.DB_USER}:${process.env.DB_PASS}@cluster0.mdnalzr.mongodb.net/?retryWrites=true&w=majority&appName=Cluster0`;

// Create a MongoClient with a MongoClientOptions object to set the Stable API version
const client = new MongoClient(uri, {
    serverApi: {
        version: ServerApiVersion.v1,
        strict: true,
        deprecationErrors: true,
    }
});

async function run() {
    try {
        // Connect the client to the server	(optional starting in v4.7)
        //await client.connect();


        const db = client.db('mealBridgeDB');
        const usersCollection = db.collection('users');
        const donationsCollection = db.collection('donations');
        const charityRequestCollection = db.collection('charityRequest');
        const transactionsCollection = db.collection('payments');
        const favoritesCollection = db.collection('favourite');
        const donationRequestsCollection = db.collection('donationRequests');
        const reviewsCollection = db.collection('review');
        const featuredCollection = db.collection('featureds');



        // custom middlewares
        const verifyFBToken = async (req, res, next) => {
            const authHeader = req.headers.authorization;
            console.log(req.headers);

            if (!authHeader) {

                return res.status(401).send({ message: 'unauthorized access' })
            }

            const token = authHeader.split(' ')[1];
            console.log(token);

            if (!token) {
                return res.status(401).send({ message: 'unauthorized access' })
            }

            // verify the token
            try {
                const decoded = await admin.auth().verifyIdToken(token);
                req.decoded = decoded;
                next();
            }
            
            catch (error) {
                console.log(error);
                
                return res.status(403).send({ message: 'forbidden access' })
            }
        };


        //admin verify
        const verifyAdmin = async (req, res, next) => {
            const email = req.decoded.email;
            const query = { email }
            const user = await usersCollection.findOne(query);
            if (!user || user.role !== 'admin') {
                return res.status(403).send({ message: 'forbidden access' })
            }
            next();
        }

        //verify Charity
        const verifyCharity = async (req, res, next) => {
            const email = req.decoded.email;
            const query = { email }
            const user = await usersCollection.findOne(query);
            if (!user || user.role !== 'charity') {
                return res.status(403).send({ message: 'forbidden access' })
            }
            next();
        }


        //verify Restaurant
        const verifyRestaurant = async (req, res, next) => {
            const email = req.decoded.email;
            const query = { email }
            const user = await usersCollection.findOne(query);
            if (!user || user.role !== 'restaurant') {
                return res.status(403).send({ message: 'forbidden access' })
            }
            next();
        }




        // user post api
        app.post('/users', async (req, res) => {
            const email = req.body.email;
            const userExists = await usersCollection.findOne({ email })
            if (userExists) {
                // update last log in
                return res.status(200).send({ message: 'User already exists', inserted: false });
            }
            const user = req.body;
            const result = await usersCollection.insertOne(user);
            res.send(result);
        });


        // GET: Get user role by email
        app.get('/users/:email/role', verifyFBToken, async (req, res) => {
            try {
                const email = req.params.email;

                if (!email) {
                    return res.status(400).send({ message: 'Email is required' });
                }

                const user = await usersCollection.findOne({ email });

                if (!user) {
                    return res.status(404).send({ message: 'User not found' });
                }

                res.send({ role: user.role || 'user' });
            } catch (error) {
                console.error('Error getting user role:', error);
                res.status(500).send({ message: 'Failed to get role' });
            }
        });

        //get all user
        app.get('/users', verifyFBToken, verifyAdmin, async (req, res) => {
            const users = await usersCollection.find().toArray();
            res.send(users);
        });


        //update role

        app.patch("/users/:id/role", verifyFBToken, verifyAdmin, async (req, res) => {
            const { id } = req.params;
            const { role } = req.body;

            // ✅ Role validation check
            if (!["admin", "user", "restaurant", "charity"].includes(role)) {
                return res.status(400).send({ message: "Invalid role" });
            }

            try {
                const result = await usersCollection.updateOne(
                    { _id: new ObjectId(id) },
                    { $set: { role } }
                );
                res.send({ message: `User role updated to ${role}`, result });
            } catch (error) {
                console.error("Error updating user role", error);
                res.status(500).send({ message: "Failed to update user role" });
            }
        });


        //delete user
        app.delete('/users/:id', verifyFBToken, verifyAdmin, async (req, res) => {
            const id = req.params.id;
            const result = await usersCollection.deleteOne({ _id: new ObjectId(id) });
            res.send(result);
        });


        // get user profile by email

        app.get('/users/:email', async (req, res) => {
            const email = req.params.email;
            console.log("Fetching user with email:", email);

            try {
                const user = await usersCollection.findOne({ email: email });
                console.log("User found:", user);
                if (!user) {
                    return res.status(404).send({ message: 'User not found' });
                }
                res.send(user);
            } catch (error) {
                console.error('Error fetching user:', error);
                res.status(500).send({ message: 'Internal Server Error' });
            }
        });


        // admin Manage Requests page

        // Get all donation requests for admin
        app.get('/admin/charity-requests',verifyFBToken, verifyAdmin, async (req, res) => {
            try {
                const result = await donationRequestsCollection.find().toArray();
                res.send(result);
            } catch (error) {
                res.status(500).send({ error: 'Failed to fetch charity requests' });
            }
        });


        // Delete a request by ID
        app.delete('/admin/charity-requests/:id',verifyFBToken,verifyAdmin, async (req, res) => {
            try {
                const id = req.params.id;
                const result = await donationRequestsCollection.deleteOne({ _id: new ObjectId(id) });
                res.send(result);
            } catch (error) {
                res.status(500).send({ error: 'Failed to delete request' });
            }
        });




        // user dashboard-------------------->

        // GET /favorites?email

        app.get("/favorites", verifyFBToken, async (req, res) => {
            const email = req.query.email;
            const favorites = await favoritesCollection.find({ userEmail: email }).toArray();
            res.send(favorites);
        });


        //DELETE /favorites/:id

        app.delete("/favorites/:id", verifyFBToken, async (req, res) => {
            const id = req.params.id;
            const result = await favoritesCollection.deleteOne({ _id: new ObjectId(id) });
            res.send(result);
        });

        //GET /reviews?email=user@gmail.com

        app.get("/reviews", verifyFBToken, async (req, res) => {
            const email = req.query.email;
            const reviews = await reviewsCollection.find({ reviewerEmail: email }).toArray();
            res.send(reviews);
        });


        //DELETE /reviews/:id

        app.delete("/reviews/:id", verifyFBToken, async (req, res) => {
            const id = req.params.id;
            const result = await reviewsCollection.deleteOne({ _id: new ObjectId(id) });
            res.send(result);
        });





        //restaurant role------------>


        //  ADD DONATION API
        app.post('/donations', verifyFBToken, verifyRestaurant, async (req, res) => {
            const donation = req.body;
            donation.created_at = new Date();
            const result = await donationsCollection.insertOne(donation);
            res.send(result);
        });


        // GET all donations
        app.get('/donations', verifyFBToken, async (req, res) => {
            const donations = await donationsCollection.find().toArray();
            res.send(donations);
        });


        // Get All Verified Donations (for All Donations Page)
        app.get('/all-donations', verifyFBToken, async (req, res) => {
            const search = req.query.search || '';
            const sortField = req.query.sort || '';
            const sortOrder = req.query.order === 'desc' ? -1 : 1;

            const filter = { status: 'Verified' };

            if (search) {
                filter.location = { $regex: search, $options: 'i' };
            }

            const sortOption = {};
            if (sortField) {
                sortOption[sortField] = sortOrder;
            }

            const donations = await donationsCollection
                .find(filter)
                .sort(sortOption)
                .toArray();

            res.send(donations);
        });


        // PATCH donation status
        app.patch('/donations/:id/status', verifyFBToken, verifyAdmin, async (req, res) => {
            const id = req.params.id;
            const { status } = req.body;

            const result = await donationsCollection.updateOne(
                { _id: new ObjectId(id) },
                { $set: { status: status } }
            );
            res.send(result);
        });


        // GET all donations by restaurant email
        app.get('/donations/restaurant/:email', verifyFBToken, verifyRestaurant, async (req, res) => {
            const email = req.params.email;
            const result = await donationsCollection.find({ restaurantEmail: email }).toArray();
            res.send(result);
        });


        // DELETE a donation by ID
        app.delete('/donations/:id', verifyFBToken, verifyRestaurant, async (req, res) => {
            const id = req.params.id;
            const result = await donationsCollection.deleteOne({ _id: new ObjectId(id) });
            res.send(result);
        });


        // GET donation by ID
        app.get('/donations/:id', verifyFBToken, async (req, res) => {
            const id = req.params.id;
            const donation = await donationsCollection.findOne({ _id: new ObjectId(id) });
            res.send(donation);
        });

        // PATCH update donation
        app.patch('/donations/:id', verifyFBToken, verifyRestaurant, async (req, res) => {
            const id = req.params.id;
            const updated = req.body;

            const result = await donationsCollection.updateOne(
                { _id: new ObjectId(id) },
                { $set: updated }
            );
            res.send(result);
        });


        // Get all verified donations
        app.get('/donations-data/verified', verifyFBToken, verifyAdmin, async (req, res) => {
            try {
                const donations = await donationsCollection.find({ status: 'Verified' }).toArray();
                res.send(donations);
            } catch (error) {
                res.status(500).send({ error: 'Failed to fetch verified donations' });
            }
        });

        // Patch: Feature a donation
        app.patch('/donations/:id/feature', verifyFBToken, verifyAdmin, async (req, res) => {
            const id = req.params.id;
            try {
                const result = await donationsCollection.updateOne(
                    { _id: new ObjectId(id) },
                    { $set: { featured: true } }
                );
                res.send(result);
            } catch (error) {
                res.status(500).send({ error: 'Failed to feature donation' });
            }
        });



        // GET /restaurant/donations/statistics?email=restaurant@gmail.com

        app.get('/restaurant/donations/statistics', async (req, res) => {
            const email = req.query.email;

            const pipeline = [
                { $match: { restaurantEmail: email } },
                {
                    $group: {
                        _id: "$foodType",
                        totalQuantity: {
                            $sum: {
                                $toInt: {
                                    $arrayElemAt: [
                                        { $split: ["$quantity", " "] }, 0 // extract numeric part from "12 portions"
                                    ]
                                }
                            }
                        }
                    }
                },
                {
                    $project: {
                        foodType: "$_id",
                        totalQuantity: 1,
                        _id: 0
                    }
                }
            ];

            const stats = await donationsCollection.aggregate(pipeline).toArray();
            res.send(stats);
        });




        //-----------restaurant dashboard for requesed donation------------>

        // GET: Get all donation requests for restaurant
        app.get('/restaurant/donation-requests', verifyFBToken, verifyRestaurant, async (req, res) => {
            const email = req.decoded.email;
            const result = await donationRequestsCollection.find({ restaurantEmail: email }).toArray();
            res.send(result);
        });

        // PATCH: Accept a request and update donation status
        app.patch('/donation-requests/accept/:id', verifyFBToken, verifyRestaurant, async (req, res) => {
            const id = req.params.id;
            const { donationId } = req.body;

            const acceptResult = await donationRequestsCollection.updateOne(
                { _id: new ObjectId(id) },
                { $set: { status: 'Accepted' } }
            );

            // Reject other requests for same donation
            const rejectOthers = await donationRequestsCollection.updateMany(
                {
                    donationId,
                    _id: { $ne: new ObjectId(id) }
                },
                { $set: { status: 'Rejected' } }
            );

            // Update donation status
            const updateDonation = await donationsCollection.updateOne(
                { _id: new ObjectId(donationId) },
                { $set: { donationStatus: 'Requested', charityEmail: req.body.charityEmail } }
            );

            res.send({ acceptResult, rejectOthers, updateDonation });
        });

        // PATCH: Reject a single request
        app.patch('/donation-requests/reject/:id', verifyFBToken, verifyRestaurant, async (req, res) => {
            const id = req.params.id;
            const result = await donationRequestsCollection.updateOne(
                { _id: new ObjectId(id) },
                { $set: { status: 'Rejected' } }
            );
            res.send(result);
        });




        //-----------------for details page------------------>
        //Save to Favorites (User/Charity only)

        app.post('/favorites', async (req, res) => {
            const favorite = req.body; // includes: userEmail, donationId, title, image, etc.
            const result = await favoritesCollection.insertOne(favorite);
            res.send(result);
        });


        //Submit Donation Request (Charity only)

        app.post('/donation-requests', verifyFBToken, verifyCharity, async (req, res) => {
            const request = req.body;
            request.status = 'Pending';
            request.createdAt = new Date();

            const result = await donationRequestsCollection.insertOne(request);
            res.send(result);
        });

        //Confirm Pickup (Charity only)

        app.patch('/donations/pickup/:id', verifyFBToken, verifyCharity, async (req, res) => {
            const id = req.params.id;
            const filter = { _id: new ObjectId(id) };
            const updateDoc = {
                $set: {
                    donationStatus: 'Picked Up'
                }
            };
            const result = await donationsCollection.updateOne(filter, updateDoc);
            res.send(result);
        });


        //Submit Review (Charity or User)

        app.post('/donations/:id/reviews', async (req, res) => {
            const review = req.body;
            review.createdAt = new Date();

            const result = await reviewsCollection.insertOne(review);
            res.send(result);
        });


        //. Get All Reviews for a Donation

        app.get('/donations/:id/reviews', async (req, res) => {
            const donationId = req.params.donationId;
            const result = await reviewsCollection.find({ donationId }).toArray();
            res.send(result);
        });

        //------------------------------------------------------------------------->



        //payment and stripe related api

        // GET charity request by user email (for checking existing requests)
        app.get('/charity-requests', verifyFBToken, async (req, res) => {
            try {
                const email = req.query.email;
                if (!email) return res.status(400).send({ message: 'Email is required' });

                const request = await charityRequestCollection.findOne({ email });
                res.send(request || null);
            } catch (error) {
                console.error('Error fetching charity request:', error);
                res.status(500).send({ message: 'Internal Server Error' });
            }
        });

        // POST new charity request (create new role request)
        app.post('/charity-requests', verifyFBToken, async (req, res) => {
            const { email, name, organizationName, mission, transactionId } = req.body;

            try {
                // Check if request already exists & pending or approved
                const existing = await charityRequestCollection.findOne({ email });

                if (existing && (existing.status === 'Pending' || existing.status === 'Approved')) {
                    return res.status(409).send({ message: 'Request already exists or already approved.' });
                }

                // Insert new charity request
                const newRequest = {
                    name,
                    email,
                    organizationName,
                    mission,
                    transactionId,
                    status: 'Pending',
                    requestDate: new Date()
                };
                const requestResult = await charityRequestCollection.insertOne(newRequest);

                // Insert transaction record
                const transaction = {
                    transactionId,
                    amount: 25,
                    email,
                    purpose: 'Charity Role Request',
                    date: new Date()
                };
                const transactionResult = await transactionsCollection.insertOne(transaction);

                res.send({ requestResult, transactionResult });
            } catch (error) {
                console.error('Charity request error:', error.message);
                res.status(500).send({ message: 'Internal Server Error' });
            }
        });



        app.post('/create-payment-intent', async (req, res) => {
            const { amount } = req.body;

            try {
                const paymentIntent = await stripe.paymentIntents.create({
                    amount, // 2500 = $25
                    currency: 'usd',
                    payment_method_types: ['card'],
                });

                res.send({ clientSecret: paymentIntent.client_secret });
            } catch (err) {
                res.status(500).send({ error: err.message });
            }
        });




        // GET: /user-transactions/:email
        app.get('/user-transactions/:email', async (req, res) => {
            const email = req.params.email;

            const transactions = await transactionsCollection.find({ email }).toArray();

            const results = await Promise.all(
                transactions.map(async (tx) => {
                    const match = await charityRequestCollection.findOne({ transactionId: tx.transactionId });

                    return {
                        transactionId: tx.transactionId,
                        amount: tx.amount,
                        date: tx.date,
                        status: match?.status || 'Pending', // Default fallback
                    };
                })
            );

            res.send(results);
        });




        //get charity all request for admin dashboard

        app.get('/charity-role-requests', verifyFBToken, verifyAdmin, async (req, res) => {
            const result = await charityRequestCollection.find().toArray();
            res.send(result);
        });

        //Approve Charity Request and Update Role

        app.patch('/charity-role-requests/approve/:id', verifyFBToken, verifyAdmin, async (req, res) => {
            const id = req.params.id;
            const email = req.body.email;

            const filter = { _id: new ObjectId(id) };

            const updateStatus = {
                $set: { status: 'Approved' }
            };

            const requestResult = await charityRequestCollection.updateOne(filter, updateStatus);
            const updateUser = await usersCollection.updateOne(
                { email: email },
                { $set: { role: 'charity' } }
            );

            res.send({ requestResult, updateUser });
        });


        //Reject Charity Request

        app.patch('/charity-role-requests/reject/:id', verifyFBToken, verifyAdmin, async (req, res) => {
            const id = req.params.id;

            const filter = { _id: new ObjectId(id) };
            const updateStatus = { $set: { status: 'Rejected' } };

            const result = await charityRequestCollection.updateOne(filter, updateStatus);
            res.send(result);
        });


        //---------------------------charity--------->

        //GET /charity/my-requests

        app.get("/charity/my-requests", verifyFBToken, verifyCharity, async (req, res) => {
            const email = req.query.email;
            const result = await donationRequestsCollection.find({ charityEmail: email }).toArray();
            res.send(result);
        });

        //DELETE /donation-requests/:id (Cancel if Pending)

        app.delete("/donation-requests/:id", verifyFBToken, verifyCharity, async (req, res) => {
            const id = req.params.id;

            // Optional: only allow deletion if status is "Pending"
            const request = await donationRequestsCollection.findOne({ _id: new ObjectId(id) });
            if (!request) return res.status(404).send({ message: "Request not found" });

            if (request.status !== "Pending") {
                return res.status(400).send({ message: "Only pending requests can be cancelled" });
            }

            const result = await donationRequestsCollection.deleteOne({ _id: new ObjectId(id) });
            res.send(result);
        });


        //GET /charity/my-pickups

        app.get("/charity/my-pickups", verifyFBToken, verifyCharity, async (req, res) => {
            const email = req.query.email;

            // Get accepted donation requests for this charity
            const requests = await donationRequestsCollection.find({
                charityEmail: email,
                status: "Accepted"
            }).toArray();

            // Join with donation info
            const donationIds = requests.map((r) => new ObjectId(r.donationId));
            const donations = await donationsCollection.find({
                _id: { $in: donationIds }
            }).toArray();

            // Combine request and donation data
            const result = requests.map((req) => {
                const matchedDonation = donations.find(d => d._id.toString() === req.donationId);
                return {
                    ...req,
                    ...matchedDonation,
                };
            });

            res.send(result);
        });

        //PATCH /donations/pickup/:id

        app.patch("/donations/pickup/:id", verifyFBToken, verifyCharity, async (req, res) => {
            const id = req.params.id;

            const updateStatus = await donationsCollection.updateOne(
                { _id: new ObjectId(id) },
                { $set: { donationStatus: "Picked Up" } }
            );

            res.send(updateStatus);
        });


        //GET /charity/received-donations

        app.get("/charity/received-donations", verifyFBToken, verifyCharity, async (req, res) => {
            const email = req.query.email;

            const requests = await donationRequestsCollection.find({
                charityEmail: email,
                status: "Accepted"
            }).toArray();

            const donationIds = requests.map((r) => new ObjectId(r.donationId));

            const donations = await donationsCollection
                .find({ _id: { $in: donationIds }, donationStatus: "Picked Up" })
                .toArray();

            // Optional: Add pickup timestamp if stored in your collection
            donations.forEach(d => {
                d.pickedUpAt = d.updated_at || d.pickedUpAt || d.created_at; // fallback logic
            });

            res.send(donations);
        });


        //Ensure donations collection stores pickup time

        app.patch("/donations/pickup/:id", verifyFBToken, verifyCharity, async (req, res) => {
            const id = req.params.id;

            const update = await donationsCollection.updateOne(
                { _id: new ObjectId(id) },
                {
                    $set: {
                        donationStatus: "Picked Up",
                        pickedUpAt: new Date()
                    }
                }
            );

            res.send(update);
        });


        // for home page

        //featured section

        app.get('/featured/donations', async (req, res) => {
            try {
                const featuredDonations = await donationsCollection.find({ featured: true }).toArray();
                res.send(featuredDonations);
            } catch (error) {
                res.status(500).send({ error: 'Failed to fetch featured donations' });
            }
        });


        // show charitu request 
        app.get('/latest/charity-requests', async (req, res) => {
            try {
                const result = await charityRequestCollection
                    .find()
                    .sort({ created_at: -1 }) // newest first
                    .limit(3)
                    .toArray();

                res.send(result);
            } catch (err) {
                res.status(500).send({ message: 'Error fetching charity requests' });
            }
        });














        // Send a ping to confirm a successful connection
        // await client.db("admin").command({ ping: 1 });
        console.log("Pinged your deployment. You successfully connected to MongoDB!");
    } finally {
        // Ensures that the client will close when you finish/error
        //await client.close();
    }
}
run().catch(console.dir);


app.get('/', (req, res) => {
    res.send('Meal Bridge Server is Running');
});

app.listen(port, () => {
    console.log(`Server running on port ${port}`);
});
