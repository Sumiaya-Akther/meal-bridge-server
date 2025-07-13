const express = require('express');
const cors = require('cors');
require('dotenv').config();
const { MongoClient, ServerApiVersion, ObjectId } = require('mongodb');
const admin = require("firebase-admin");
//const stripe = require('stripe')(process.env.PAYMENT_GATWAY_KEY);
const app = express();
const port = process.env.PORT || 5000;

// Middleware
app.use(cors());
app.use(express.json());


var serviceAccount = require("./firebase-serviceAccountKey.json");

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
        app.get('/users', verifyFBToken, async (req, res) => {
            const users = await usersCollection.find().toArray();
            res.send(users);
        });


        //update role

        app.patch("/users/:id/role", verifyFBToken, async (req, res) => {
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
        app.delete('/users/:id', verifyFBToken, async (req, res) => {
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



        //restaurant role------------>


        //  ADD DONATION API
        app.post('/donations', verifyFBToken, async (req, res) => {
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

        // PATCH donation status
        app.patch('/donations/:id/status', verifyFBToken, async (req, res) => {
            const id = req.params.id;
            const { status } = req.body;

            const result = await donationsCollection.updateOne(
                { _id: new ObjectId(id) },
                { $set: { status: status } }
            );
            res.send(result);
        });


        // GET all donations by restaurant email
        app.get('/donations/restaurant/:email', verifyFBToken, async (req, res) => {
            const email = req.params.email;
            const result = await donationsCollection.find({ restaurantEmail: email }).toArray();
            res.send(result);
        });


        // DELETE a donation by ID
        app.delete('/donations/:id', verifyFBToken, async (req, res) => {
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
        app.patch('/donations/:id', verifyFBToken, async (req, res) => {
            const id = req.params.id;
            const updated = req.body;

            const result = await donationsCollection.updateOne(
                { _id: new ObjectId(id) },
                { $set: updated }
            );
            res.send(result);
        });


        // Get all verified donations
        app.get('/donations-data/verified', verifyFBToken, async (req, res) => {
            try {
                const donations = await donationsCollection.find({ status: 'Verified' }).toArray();
                res.send(donations);
            } catch (error) {
                res.status(500).send({ error: 'Failed to fetch verified donations' });
            }
        });

        // Patch: Feature a donation
        app.patch('/donations/:id/feature', verifyFBToken, async (req, res) => {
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



















        // Send a ping to confirm a successful connection
        await client.db("admin").command({ ping: 1 });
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
